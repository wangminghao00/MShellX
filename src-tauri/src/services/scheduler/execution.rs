use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

use crate::core::runtime_session::{EphemeralExecRequest, EphemeralRemoteExecPort};
use crate::db;
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopProxyType};
use crate::services::ConnectionService;

use super::storage::{delete_run_state, get_run_state, upsert_run_state};
use super::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskEvent,
};

const SCHEDULER_EVENT: &str = "scheduler-task-event";
const SCHEDULER_MAX_RETRIES: usize = 3;
const SCHEDULER_RETRY_DELAY_SECS: u64 = 5;

pub(super) async fn execute_task(
    connections: &ConnectionService,
    remote_exec: std::sync::Arc<dyn EphemeralRemoteExecPort>,
    task: &SchedulerTaskDefinition,
    app: &AppHandle,
) -> Result<()> {
    let previous_state = get_run_state(&task.id)?;
    let mut attempt = previous_state
        .as_ref()
        .map(|state| state.attempt.max(1) as usize)
        .unwrap_or(1usize);

    loop {
        emit_scheduler_event(
            app,
            task,
            "running",
            &format!("Task started (attempt {attempt}/{SCHEDULER_MAX_RETRIES})"),
        );
        persist_run(
            task,
            "running",
            &format!("Task started (attempt {attempt}/{SCHEDULER_MAX_RETRIES})"),
        )?;
        persist_state(
            task,
            "running",
            attempt,
            previous_state
                .as_ref()
                .map(|state| state.current_step_index.max(0) as usize)
                .unwrap_or(0),
            true,
            "",
        )?;

        let result =
            execute_task_attempt(connections, remote_exec.clone(), task, app, attempt).await;
        match result {
            Ok(()) => {
                emit_scheduler_event(app, task, "completed", "Task finished");
                persist_run(task, "completed", "Task finished")?;
                let _ = delete_run_state(&task.id);
                return Ok(());
            }
            Err(error) => {
                let message = error.to_string();
                emit_scheduler_event(app, task, "failed", &message);
                persist_run(task, "failed", &message)?;
                persist_state(task, "failed", attempt, task.steps.len(), false, &message)?;

                if attempt >= SCHEDULER_MAX_RETRIES {
                    return Err(error);
                }

                attempt += 1;
                let retry_message = format!(
                    "Retrying in {SCHEDULER_RETRY_DELAY_SECS}s (attempt {attempt}/{SCHEDULER_MAX_RETRIES})"
                );
                emit_scheduler_event(app, task, "retrying", &retry_message);
                persist_run(task, "retrying", &retry_message)?;
                persist_state(task, "retrying", attempt, 0, false, &retry_message)?;
                sleep(Duration::from_secs(SCHEDULER_RETRY_DELAY_SECS)).await;
            }
        }
    }
}

async fn execute_task_attempt(
    connections: &ConnectionService,
    remote_exec: std::sync::Arc<dyn EphemeralRemoteExecPort>,
    task: &SchedulerTaskDefinition,
    app: &AppHandle,
    attempt: usize,
) -> Result<()> {
    let connection = connections.get_runtime_config(&task.connection_id)?;
    let options = to_exec_request(connection);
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
    for (index, step) in task.steps.iter().enumerate().skip(start_step_index) {
        let should_run = match step.condition {
            SchedulerTaskCondition::Always => true,
            SchedulerTaskCondition::OnSuccess => last_success,
            SchedulerTaskCondition::OnFailure => !last_success,
        };

        if !should_run {
            continue;
        }

        match session.exec_with_status(&step.command).await {
            Ok(result) if result.exit_code.unwrap_or_default() == 0 => {
                last_success = true;
                emit_scheduler_event(app, task, "stepSuccess", result.stdout.trim());
                persist_run(task, "stepSuccess", result.stdout.trim())?;
                persist_state(
                    task,
                    "running",
                    attempt,
                    index + 1,
                    true,
                    result.stdout.trim(),
                )?;
            }
            Ok(result) => {
                last_success = false;
                let message = if result.stderr.trim().is_empty() {
                    format!(
                        "Command exited with code {}",
                        result.exit_code.unwrap_or(-1)
                    )
                } else {
                    format!(
                        "Command exited with code {}: {}",
                        result.exit_code.unwrap_or(-1),
                        result.stderr.trim()
                    )
                };
                emit_scheduler_event(app, task, "stepFailed", &message);
                persist_run(task, "stepFailed", &message)?;
                persist_state(task, "running", attempt, index + 1, false, &message)?;
            }
            Err(error) => {
                last_success = false;
                emit_scheduler_event(app, task, "stepFailed", &error.to_string());
                persist_run(task, "stepFailed", &error.to_string())?;
                persist_state(
                    task,
                    "running",
                    attempt,
                    index + 1,
                    false,
                    &error.to_string(),
                )?;
            }
        }
    }

    let _ = session.close().await;
    if last_success {
        Ok(())
    } else {
        Err(AppError::Other(format!("Task {} failed", task.name)))
    }
}

fn emit_scheduler_event(
    app: &AppHandle,
    task: &SchedulerTaskDefinition,
    status: &'static str,
    message: &str,
) {
    let created_at = crate::utils::unix_timestamp_ms() as i64;
    let _ = app.emit(
        SCHEDULER_EVENT,
        SchedulerTaskEvent {
            task_id: task.id.clone(),
            task_name: task.name.clone(),
            status: status.to_string(),
            message: message.to_string(),
            created_at,
        },
    );
}

fn to_exec_request(config: crate::types::ConnectionConfigNodeDto) -> EphemeralExecRequest {
    let proxy = {
        let proxy_type = DesktopProxyType::from_config(&config.proxy_type);
        let proxy_host = config.proxy_host.trim();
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
    };

    EphemeralExecRequest {
        host: config.host,
        port: config.port as u16,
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
        "INSERT INTO scheduler_task_runs (id, task_id, task_name, status, message, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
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
