use std::sync::Arc;
use std::time::Instant;

use tokio::time::{sleep, Duration};

use crate::core::runtime_session::{
    EphemeralExecRequest, EphemeralRemoteExecPort, EphemeralRemoteExecSession,
};
use crate::db;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopProxyType};
use crate::services::scheduler::SchedulerTaskEvent;
use crate::services::{scripts, ConnectionService};
use crate::types::{ConnectionConfigNodeDto, ConnectionProtocol};

use super::storage::{delete_run_state, get_run_state, upsert_run_state};
use super::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskStep,
};

pub(super) async fn execute_task(
    connections: &ConnectionService,
    remote_exec: Arc<dyn EphemeralRemoteExecPort>,
    realtime: &WebSocketService,
    task: &SchedulerTaskDefinition,
) -> Result<()> {
    let execution_id = crate::utils::generate_id();
    let previous_state = get_run_state(&task.id)?;
    let total_attempts = task.max_retries as usize + 1;
    let mut attempt = previous_state
        .as_ref()
        .map(|state| state.attempt.max(1) as usize)
        .unwrap_or(1usize);

    log::info!(
        "[scheduler-run] start execution_id={} task_id={} task_name={} connection_id={} step_count={} resumed={} total_attempts={}",
        execution_id,
        task.id,
        task.name,
        task.connection_id,
        task.steps.len(),
        previous_state.is_some(),
        total_attempts
    );

    loop {
        let attempt_state = get_run_state(&task.id)?;
        let resume_from_running = attempt_state
            .as_ref()
            .is_some_and(|state| state.status == "running");
        let start_message = format!("Task started (attempt {attempt}/{total_attempts})");
        emit_scheduler_event(realtime, task, "running", &start_message);
        persist_run(task, "running", &start_message)?;
        persist_state(
            task,
            "running",
            attempt,
            attempt_state
                .as_ref()
                .map(|state| state.current_step_index.max(0) as usize)
                .unwrap_or(0),
            attempt_state
                .as_ref()
                .filter(|_| resume_from_running)
                .map(|state| state.last_success)
                .unwrap_or(true),
            attempt_state
                .as_ref()
                .filter(|_| resume_from_running)
                .map(|state| state.last_message.as_str())
                .unwrap_or(""),
        )?;

        let attempt_started = Instant::now();
        let result =
            execute_task_attempt(connections, remote_exec.clone(), realtime, task, attempt).await;
        match result {
            Ok(()) => {
                emit_scheduler_event(realtime, task, "completed", "Task finished");
                log::info!(
                    "[scheduler-run] finish execution_id={} task_id={} attempt={} duration_ms={} outcome=completed",
                    execution_id,
                    task.id,
                    attempt,
                    attempt_started.elapsed().as_millis()
                );
                persist_run(task, "completed", "Task finished")?;
                let _ = delete_run_state(&task.id);
                return Ok(());
            }
            Err(error) => {
                let message = error.to_string();
                emit_scheduler_event(realtime, task, "failed", &message);
                log::warn!(
                    "[scheduler-run] finish execution_id={} task_id={} attempt={} duration_ms={} outcome=failed message={}",
                    execution_id,
                    task.id,
                    attempt,
                    attempt_started.elapsed().as_millis(),
                    truncate_scheduler_message(&message)
                );
                persist_run(task, "failed", &message)?;
                persist_state(task, "failed", attempt, task.steps.len(), false, &message)?;

                if attempt >= total_attempts {
                    return Err(error);
                }

                attempt += 1;
                let retry_message = format!(
                    "Retrying in {}s (attempt {attempt}/{total_attempts})",
                    task.retry_delay_seconds
                );
                emit_scheduler_event(realtime, task, "retrying", &retry_message);
                persist_run(task, "retrying", &retry_message)?;
                persist_state(task, "retrying", attempt, 0, false, &retry_message)?;
                sleep(Duration::from_secs(task.retry_delay_seconds)).await;
            }
        }
    }
}

async fn execute_task_attempt(
    connections: &ConnectionService,
    remote_exec: Arc<dyn EphemeralRemoteExecPort>,
    realtime: &WebSocketService,
    task: &SchedulerTaskDefinition,
    attempt: usize,
) -> Result<()> {
    let connection = connections.get_runtime_config(&task.connection_id)?;
    let options = to_exec_request(connection);
    log::info!(
        "[scheduler-run] session-open task_id={} attempt={} host={} port={} user={} proxy_enabled={}",
        task.id,
        attempt,
        options.host,
        options.port,
        options.username,
        options.proxy.is_some()
    );
    let session = remote_exec.open(options).await?;

    let previous_state = get_run_state(&task.id)?;
    let start_step_index = previous_state
        .as_ref()
        .map(|state| state.current_step_index.max(0) as usize)
        .unwrap_or(0usize)
        .min(task.steps.len());

    let mut last_success = previous_state
        .as_ref()
        .map(|state| state.last_success)
        .unwrap_or(true);
    let mut last_message = previous_state
        .as_ref()
        .map(|state| state.last_message.clone())
        .unwrap_or_default();

    for (index, step) in task.steps.iter().enumerate().skip(start_step_index) {
        let should_run = match step.condition {
            SchedulerTaskCondition::Always => true,
            SchedulerTaskCondition::OnSuccess => last_success,
            SchedulerTaskCondition::OnFailure => !last_success,
        };

        if !should_run {
            log::info!(
                "[scheduler-run] step-skip task_id={} attempt={} step_index={} step_id={} script_id={} condition={:?}",
                task.id,
                attempt,
                index,
                step.id,
                step.script_id,
                step.condition
            );
            persist_state(
                task,
                "running",
                attempt,
                index + 1,
                last_success,
                &last_message,
            )?;
            continue;
        }

        let step_started = Instant::now();
        let script = load_step_script(step)?;
        log::info!(
            "[scheduler-run] step-start task_id={} attempt={} step_index={} step_id={} script_id={} command_count={}",
            task.id,
            attempt,
            index,
            step.id,
            step.script_id,
            script.commands.len()
        );

        match execute_script_commands(session.clone(), &script.name, &script.commands).await {
            Ok(message) => {
                last_success = true;
                last_message = message.clone();
                log::info!(
                    "[scheduler-run] step-finish task_id={} attempt={} step_index={} duration_ms={} outcome=success message={}",
                    task.id,
                    attempt,
                    index,
                    step_started.elapsed().as_millis(),
                    truncate_scheduler_message(&message)
                );
                emit_scheduler_event(realtime, task, "stepSuccess", &message);
                persist_run(task, "stepSuccess", &message)?;
                persist_state(task, "running", attempt, index + 1, true, &message)?;
            }
            Err(message) => {
                last_success = false;
                last_message = message.clone();
                log::warn!(
                    "[scheduler-run] step-finish task_id={} attempt={} step_index={} duration_ms={} outcome=failed message={}",
                    task.id,
                    attempt,
                    index,
                    step_started.elapsed().as_millis(),
                    truncate_scheduler_message(&message)
                );
                emit_scheduler_event(realtime, task, "stepFailed", &message);
                persist_run(task, "stepFailed", &message)?;
                persist_state(task, "running", attempt, index + 1, false, &message)?;
            }
        }
    }

    let _ = session.close().await;
    if last_success {
        Ok(())
    } else if last_message.trim().is_empty() {
        Err(AppError::Other(format!("Task {} failed", task.name)))
    } else {
        Err(AppError::Other(last_message))
    }
}

async fn execute_script_commands(
    session: Arc<dyn EphemeralRemoteExecSession>,
    script_name: &str,
    commands: &[String],
) -> std::result::Result<String, String> {
    if commands.is_empty() {
        return Err(format!("Script `{script_name}` has no commands."));
    }

    let mut last_output = String::new();
    for command in commands {
        match session.exec_with_status(command).await {
            Ok(result) if result.exit_code.unwrap_or_default() == 0 => {
                if !result.stdout.trim().is_empty() {
                    last_output = result.stdout.trim().to_string();
                } else if !result.combined.trim().is_empty() {
                    last_output = result.combined.trim().to_string();
                }
            }
            Ok(result) => {
                let detail = if result.stderr.trim().is_empty() {
                    format!(
                        "command exited with code {}",
                        result.exit_code.unwrap_or(-1)
                    )
                } else {
                    format!(
                        "command exited with code {}: {}",
                        result.exit_code.unwrap_or(-1),
                        result.stderr.trim()
                    )
                };
                return Err(build_script_failure_message(script_name, command, &detail));
            }
            Err(error) => {
                return Err(build_script_failure_message(
                    script_name,
                    command,
                    &error.to_string(),
                ));
            }
        }
    }

    Ok(build_script_success_message(
        script_name,
        commands.len(),
        &last_output,
    ))
}

fn load_step_script(step: &SchedulerTaskStep) -> Result<scripts::ScriptRecord> {
    let script = scripts::get_script(&step.script_id)?.ok_or_else(|| {
        AppError::Other(format!(
            "Script `{}` referenced by task step `{}` was not found.",
            step.script_id, step.id
        ))
    })?;

    if script.commands.is_empty() {
        return Err(AppError::Other(format!(
            "Script `{}` referenced by task step `{}` has no commands.",
            step.script_id, step.id
        )));
    }

    Ok(script)
}

fn build_script_success_message(
    script_name: &str,
    command_count: usize,
    last_output: &str,
) -> String {
    if last_output.trim().is_empty() {
        return format!("Script `{script_name}` completed ({command_count} commands).");
    }

    format!(
        "Script `{script_name}` completed: {}",
        truncate_scheduler_message(last_output)
    )
}

fn build_script_failure_message(script_name: &str, command: &str, detail: &str) -> String {
    format!(
        "Script `{script_name}` failed on `{}`: {}",
        truncate_scheduler_message(command),
        detail.trim()
    )
}

fn emit_scheduler_event(
    realtime: &WebSocketService,
    task: &SchedulerTaskDefinition,
    status: &'static str,
    message: &str,
) {
    let event = SchedulerTaskEvent {
        task_id: task.id.clone(),
        task_name: task.name.clone(),
        status: status.to_string(),
        message: message.to_string(),
        created_at: crate::utils::unix_timestamp_ms() as i64,
    };
    realtime.broadcast_scheduler_event(event);
}

fn to_exec_request(config: ConnectionConfigNodeDto) -> EphemeralExecRequest {
    let port = scheduler_exec_port(&config);
    let proxy = {
        let proxy_type = DesktopProxyType::from_config(&config.proxy_type);
        let proxy_host = config.proxy_host.trim();
        if config.protocol == ConnectionProtocol::Ssh {
            if let Some(proxy_type) = proxy_type {
                if !proxy_host.is_empty() {
                    Some(DesktopProxyOptions {
                        proxy_type,
                        host: proxy_host.to_string(),
                        port: config.proxy_port as u16,
                        username: non_empty(&config.proxy_username),
                        password: non_empty(&config.proxy_password),
                    })
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        }
    };

    EphemeralExecRequest {
        host: config.host,
        port,
        username: config.username,
        ssh_auth_mode: config.ssh_auth_mode,
        password: if config.password.trim().is_empty() {
            None
        } else {
            Some(config.password)
        },
        key_path: None,
        private_key: if config.private_key.trim().is_empty() {
            None
        } else {
            Some(config.private_key)
        },
        private_key_passphrase: if config.private_key_passphrase.trim().is_empty() {
            None
        } else {
            Some(config.private_key_passphrase)
        },
        keepalive_seconds: (config.ssh_keepalive_seconds > 0)
            .then_some(config.ssh_keepalive_seconds as u64),
        initial_rows: Some(32),
        initial_cols: Some(120),
        proxy,
        terminal_encoding: Some(config.terminal_encoding),
        terminal_type: Some(config.terminal_type),
        startup_command: None,
        ssh_strict_host_key: config.ssh_strict_host_key,
    }
}

fn scheduler_exec_port(config: &ConnectionConfigNodeDto) -> u16 {
    let raw_port = match config.protocol {
        ConnectionProtocol::Mosh => config.mosh_ssh_port,
        _ => config.port,
    };

    u16::try_from(raw_port)
        .ok()
        .filter(|port| *port > 0)
        .unwrap_or(22)
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn persist_run(task: &SchedulerTaskDefinition, status: &str, message: &str) -> Result<()> {
    db::execute(
        "INSERT INTO scheduler_task_runs (id, task_id, task_name, status, message, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![
            uuid::Uuid::new_v4().to_string(),
            task.id,
            task.name,
            status,
            message,
            crate::utils::unix_timestamp_ms() as i64
        ],
    )
    .map(|_| ())
}

fn persist_state(
    task: &SchedulerTaskDefinition,
    status: &str,
    attempt: usize,
    step_index: usize,
    last_success: bool,
    message: &str,
) -> Result<()> {
    upsert_run_state(&SchedulerRunState {
        task_id: task.id.clone(),
        status: status.to_string(),
        attempt: attempt as i64,
        current_step_index: step_index as i64,
        last_success,
        last_message: message.to_string(),
        updated_at: crate::utils::unix_timestamp_ms() as i64,
    })
}

#[cfg(test)]
mod tests {
    use super::{scheduler_exec_port, to_exec_request};
    use crate::types::{
        create_default_vnc_config, ConnectionConfigNodeDto, ConnectionNodeKind, ConnectionProtocol,
        SshAuthMode,
    };

    fn sample_connection(protocol: ConnectionProtocol) -> ConnectionConfigNodeDto {
        ConnectionConfigNodeDto {
            id: "conn-1".to_string(),
            kind: ConnectionNodeKind::Config,
            parent_id: None,
            name: "Connection".to_string(),
            created_at: 0,
            updated_at: 0,
            protocol,
            host: "example.test".to_string(),
            port: 60001,
            remark: String::new(),
            username: "demo".to_string(),
            password: "secret".to_string(),
            private_key: String::new(),
            private_key_passphrase: String::new(),
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm-256color".to_string(),
            startup_command: String::new(),
            proxy_type: "http".to_string(),
            proxy_host: "proxy.test".to_string(),
            proxy_port: 8080,
            proxy_username: "proxy-user".to_string(),
            proxy_password: "proxy-pass".to_string(),
            tunnel_enabled: false,
            tunnel_host: String::new(),
            tunnel_port: 0,
            rdp_resolution: "1280x720".to_string(),
            rdp_fullscreen: false,
            rdp_map_clipboard: true,
            rdp_local_drives: false,
            rdp_smart_acceleration: true,
            ssh_auth_mode: SshAuthMode::Password,
            ssh_agent_forward: false,
            ssh_compression: false,
            ssh_strict_host_key: true,
            ssh_x11_forward: false,
            ssh_keepalive_seconds: 30,
            mosh_ssh_port: 2222,
            mosh_predict_mode: "adaptive".to_string(),
            mosh_server_command: String::new(),
            mosh_udp_port_range: String::new(),
            serial_data_bits: 8,
            serial_stop_bits: "1".to_string(),
            serial_parity: "none".to_string(),
            serial_flow_control: "none".to_string(),
            serial_local_echo: false,
            serial_rts_on_connect: false,
            serial_dtr_on_connect: false,
            rdp_domain: String::new(),
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            rdp_dynamic_resize: true,
            rdp_printer_redirect: false,
            rdp_target_fps: 30,
            rdp_backup_targets: String::new(),
            rdp_auto_reconnect: true,
            rdp_connect_timeout_ms: 8000,
            rdp_health_check_ms: 5000,
            rdp_legacy_security_enabled: false,
            rdp_tls_validation: "systemOrTrustStore".to_string(),
            vnc: create_default_vnc_config(),
            transport_priority: "tcp,quic,relay".to_string(),
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: String::new(),
            turn_servers: String::new(),
            relay_endpoint: String::new(),
            relay_token: String::new(),
        }
    }

    #[test]
    fn scheduler_exec_port_prefers_mosh_bootstrap_port() {
        let config = sample_connection(ConnectionProtocol::Mosh);

        assert_eq!(scheduler_exec_port(&config), 2222);
    }

    #[test]
    fn scheduler_exec_port_uses_endpoint_port_for_ssh() {
        let mut config = sample_connection(ConnectionProtocol::Ssh);
        config.port = 2200;

        assert_eq!(scheduler_exec_port(&config), 2200);
    }

    #[test]
    fn scheduler_exec_request_strips_proxy_for_mosh() {
        let request = to_exec_request(sample_connection(ConnectionProtocol::Mosh));

        assert_eq!(request.port, 2222);
        assert!(request.proxy.is_none());
    }

    #[test]
    fn scheduler_exec_request_keeps_proxy_for_ssh() {
        let request = to_exec_request(sample_connection(ConnectionProtocol::Ssh));

        assert_eq!(request.port, 60001);
        let proxy = request
            .proxy
            .expect("ssh scheduler request should keep proxy");
        assert_eq!(proxy.host, "proxy.test");
        assert_eq!(proxy.port, 8080);
        assert_eq!(proxy.username.as_deref(), Some("proxy-user"));
        assert_eq!(proxy.password.as_deref(), Some("proxy-pass"));
    }
}

fn truncate_scheduler_message(value: &str) -> String {
    const MAX_LOG_CHARS: usize = 160;
    let trimmed = value.trim();
    let mut chars = trimmed.chars();
    let shortened: String = chars.by_ref().take(MAX_LOG_CHARS).collect();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}
