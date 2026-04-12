use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio::time::{interval, sleep, MissedTickBehavior};

use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    build_retry_backoff, runtime_error_args, DesktopConnectionRequest, DesktopConnectionState,
    DesktopFailureKind, DesktopRecoveryAction, DesktopSessionHandle, DesktopSupervisor,
    DesktopSupervisorLease, DesktopViewerControlEventV2, RuntimeErrorV3,
};

use super::local_runtime::{RdpLocalRuntimeCommand, RdpLocalRuntimeEvent, RdpLocalRuntimeSender};
use super::probe::{probe_rdp, RdpProbeResult};
use super::RdpClient;

#[derive(Debug)]
pub enum RdpInputEvent {
    Pointer { x: u16, y: u16, buttons: u8 },
    Key { key: String, down: bool },
    Clipboard { text: Option<String> },
    Refresh,
    Pause { paused: bool },
    Close,
}

#[derive(Debug, Clone)]
pub struct RdpSessionState {
    pub run_id: String,
    pub input_tx: mpsc::UnboundedSender<RdpInputEvent>,
    pub runtime_tx: RdpLocalRuntimeSender,
}

pub async fn run_rdp_loop(
    client: RdpClient,
    app: AppHandle,
    lease: DesktopSupervisorLease,
    session_id: String,
    session: DesktopSessionHandle,
    request: DesktopConnectionRequest,
    runtime: Arc<DashMap<String, RdpSessionState>>,
    probes: Arc<DashMap<String, RdpProbeResult>>,
    viewers: DesktopRealtimeSessionHub,
    supervisor: DesktopSupervisor,
    mut input_rx: mpsc::UnboundedReceiver<RdpInputEvent>,
    mut runtime_event_rx: mpsc::UnboundedReceiver<RdpLocalRuntimeEvent>,
) {
    let health_check_interval = Duration::from_millis(u64::from(request.health_check_ms.max(1000)));
    let health_check_timeout =
        Duration::from_millis(u64::from(request.connect_timeout_ms.max(1000)));
    let mut health_interval = interval(health_check_interval);
    health_interval.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut ended_with_error = false;
    let mut display_paused = session.snapshot().await.metadata.display_paused;

    loop {
        tokio::select! {
            _ = health_interval.tick() => {
                match probe_rdp(
                    &request.host,
                    request.port,
                    request.proxy.as_ref(),
                    health_check_timeout,
                )
                .await
                {
                    Ok(probe) => {
                        probes.insert(session_id.clone(), probe);
                        let _ = supervisor.heartbeat(&lease, &session).await;
                    }
                    Err(error) => {
                        if !is_active_runtime(&runtime, &session_id, &lease.worker_id) {
                            break;
                        }
                        let runtime_error = RuntimeErrorV3::new(
                            "RDP_HEALTH_CHECK_FAILED",
                            "desktop.error.rdpHealthCheckFailed",
                            runtime_error_args(&[
                                ("sessionId", session_id.clone()),
                                ("detail", error.to_string()),
                            ]),
                            true,
                            DesktopFailureKind::Transport,
                            DesktopRecoveryAction::ManualRetry,
                        );
                        handle_runtime_error(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            &session_id,
                            &runtime,
                            &lease.worker_id,
                            runtime_error,
                        )
                        .await;
                        ended_with_error = true;
                        break;
                    }
                }
            }
            maybe_input = input_rx.recv() => {
                let Some(input) = maybe_input else { break; };
                match input {
                    RdpInputEvent::Pointer { x, y, buttons } => {
                        if display_paused {
                            continue;
                        }
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Pointer { x, y, buttons },
                        );
                    }
                    RdpInputEvent::Key { key, down } => {
                        if display_paused {
                            continue;
                        }
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Key { key, down },
                        );
                    }
                    RdpInputEvent::Clipboard { text } => {
                        session.update_clipboard(text.clone()).await;
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Clipboard { text: text.clone() },
                        );
                        let _ = viewers.send_control(
                            &session_id,
                            DesktopViewerControlEventV2::clipboard(session.snapshot().await, text.clone()),
                        );
                        if display_paused {
                            continue;
                        }
                    }
                    RdpInputEvent::Refresh => {
                        if display_paused {
                            continue;
                        }
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Refresh,
                        );
                    }
                    RdpInputEvent::Pause { paused } => {
                        display_paused = paused;
                        session.update_display_paused(paused).await;
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Pause(paused),
                        );
                        if !paused {
                            let _ = supervisor.heartbeat(&lease, &session).await;
                        }
                    }
                    RdpInputEvent::Close => {
                        let _ = client.send_runtime_command(
                            &session_id,
                            RdpLocalRuntimeCommand::Close,
                        );
                        break;
                    }
                }
            }
            maybe_runtime_event = runtime_event_rx.recv() => {
                let Some(event) = maybe_runtime_event else { break; };
                match event {
                    RdpLocalRuntimeEvent::Stopped { requested, message } => {
                        if requested {
                            break;
                        }
                        if !is_active_runtime(&runtime, &session_id, &lease.worker_id) {
                            break;
                        }
                        let runtime_error = RuntimeErrorV3::new(
                            "RDP_RUNTIME_STOPPED",
                            "desktop.error.rdpRuntimeStopped",
                            runtime_error_args(&[
                                ("sessionId", session_id.clone()),
                                (
                                    "detail",
                                    message.unwrap_or_else(|| "runtime-stopped".to_string()),
                                ),
                            ]),
                            true,
                            DesktopFailureKind::Transport,
                            DesktopRecoveryAction::ManualRetry,
                        );
                        handle_runtime_error(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            &session_id,
                            &runtime,
                            &lease.worker_id,
                            runtime_error,
                        )
                        .await;
                        ended_with_error = true;
                        break;
                    }
                }
            }
        }
    }

    let is_active = is_active_runtime(&runtime, &session_id, &lease.worker_id);
    if is_active {
        let _ = runtime.remove(&session_id);
        if supervisor.clear_current(&lease) {
            session.clear_worker_identity().await;
        }
    }
    if ended_with_error && is_active && request.auto_reconnect {
        let reconnect_backoff = build_retry_backoff(
            request.retry_max_attempts,
            request.retry_backoff_base_ms,
            request.retry_backoff_max_ms,
            request.retry_jitter_ratio,
        );
        schedule_auto_reconnect(client, app, session_id, session, reconnect_backoff);
        return;
    }
    if !ended_with_error && is_active {
        session
            .update_state(DesktopConnectionState::Disconnected, None)
            .await;
        let _ = client
            .push_viewer_status(&session_id, Some("desktop.status.rdpSessionClosed".to_string()))
            .await;
    }
}

fn is_active_runtime(
    runtime: &Arc<DashMap<String, RdpSessionState>>,
    session_id: &str,
    run_id: &str,
) -> bool {
    runtime
        .get(session_id)
        .map(|entry| entry.run_id == run_id)
        .unwrap_or(false)
}

async fn handle_runtime_error(
    client: &RdpClient,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    session_id: &str,
    runtime: &Arc<DashMap<String, RdpSessionState>>,
    run_id: &str,
    runtime_error: RuntimeErrorV3,
) {
    if !is_active_runtime(runtime, session_id, run_id) {
        return;
    }
    let message = runtime_error.message_key.clone();
    let message_args = runtime_error.args.clone();
    let _ = supervisor.mark_error(lease, Some(message.clone()));
    session.mark_runtime_error_v3(runtime_error.clone()).await;
    session
        .update_state(DesktopConnectionState::Error, Some(message.clone()))
        .await;
    session.update_runtime_error(Some(runtime_error)).await;
    if client.viewers.is_attached(session_id) {
        let _ = client.push_viewer_runtime_state_with_args(
            session_id,
            Some(message),
            Some(message_args),
        )
        .await;
    }
}

fn schedule_auto_reconnect(
    client: RdpClient,
    app: AppHandle,
    session_id: String,
    session: DesktopSessionHandle,
    reconnect_backoff: Vec<Duration>,
) {
    tokio::spawn(async move {
        for (attempt_index, delay) in reconnect_backoff.iter().enumerate() {
            if client.requests.get(&session_id).is_none()
                || client.runtime.get(&session_id).is_some()
            {
                return;
            }

            session.mark_reconnect_attempt().await;
            session
                .update_state(DesktopConnectionState::Reconnecting, None)
                .await;
            let reconnect_message_key = "desktop.status.rdpAutoReconnectRetry".to_string();
            let reconnect_message_args = runtime_error_args(&[
                ("sessionId", session_id.clone()),
                ("attempt", (attempt_index + 1).to_string()),
                ("total", reconnect_backoff.len().to_string()),
                ("delaySeconds", delay.as_secs().to_string()),
            ]);
            let _ = client
                .push_viewer_runtime_state_with_args(
                    &session_id,
                    Some(reconnect_message_key.clone()),
                    Some(reconnect_message_args.clone()),
                )
                .await;
            let _ = client
                .push_viewer_status_with_args(
                    &session_id,
                    Some(reconnect_message_key),
                    Some(reconnect_message_args),
                )
                .await;

            sleep(*delay).await;

            if client.requests.get(&session_id).is_none()
                || client.runtime.get(&session_id).is_some()
            {
                return;
            }

            let Ok(request) = client.request(&session_id) else {
                return;
            };

            let _ = client
                .run_probe(&app, &session_id, session.clone(), request.clone())
                .await;
            if client.runtime.get(&session_id).is_some() {
                return;
            }
        }

        if client.requests.get(&session_id).is_none() || client.runtime.get(&session_id).is_some() {
            return;
        }

        let runtime_error = RuntimeErrorV3::new(
            "RDP_AUTO_RECONNECT_EXHAUSTED",
            "desktop.error.rdpAutoReconnectExhausted",
            runtime_error_args(&[
                ("sessionId", session_id.clone()),
                ("attempts", reconnect_backoff.len().to_string()),
                ("detail", "auto-reconnect-exhausted".to_string()),
            ]),
            false,
            DesktopFailureKind::Transport,
            DesktopRecoveryAction::ManualRetry,
        );
        session.mark_runtime_error_v3(runtime_error.clone()).await;
        session
            .update_state(
                DesktopConnectionState::Error,
                Some(runtime_error.message_key.clone()),
            )
            .await;
        session.update_runtime_error(Some(runtime_error.clone())).await;
        let _ = client
            .push_viewer_runtime_state_with_args(
                &session_id,
                Some(runtime_error.message_key.clone()),
                Some(runtime_error.args.clone()),
            )
            .await;
        let _ = client
            .push_viewer_status_with_args(
                &session_id,
                Some(runtime_error.message_key),
                Some(runtime_error.args),
            )
            .await;
    });
}
