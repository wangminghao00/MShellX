use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio::time::{interval, sleep, MissedTickBehavior};

use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopConnectionState, DesktopEventData, DesktopEventPublisher,
    DesktopProtocol, DesktopSessionHandle, DesktopSupervisor, DesktopSupervisorLease,
    DesktopViewerControlEventV2,
};

use super::local_runtime::{RdpLocalRuntimeCommand, RdpLocalRuntimeEvent, RdpLocalRuntimeSender};
use super::probe::{probe_rdp, RdpProbeResult};
use super::RdpClient;

const AUTO_RECONNECT_BACKOFF: [Duration; 3] = [
    Duration::from_secs(1),
    Duration::from_secs(2),
    Duration::from_secs(5),
];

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
    let publisher = DesktopEventPublisher::new(app.clone());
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
                        let message = format!("RDP health check failed: {error}");
                        handle_runtime_error(
                            &client,
                            &supervisor,
                            &lease,
                            &publisher,
                            &session,
                            &session_id,
                            &runtime,
                            &lease.worker_id,
                            message,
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
                            publisher.emit(
                                &session_id,
                                DesktopProtocol::Rdp,
                                "clipboard",
                                None,
                                DesktopEventData {
                                    clipboard: text,
                                    ..DesktopEventData::default()
                                },
                            );
                            continue;
                        }
                        publisher.emit(
                            &session_id,
                            DesktopProtocol::Rdp,
                            "clipboard",
                            None,
                            DesktopEventData {
                                clipboard: text,
                                ..DesktopEventData::default()
                            },
                        );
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
                        let message =
                            message.unwrap_or_else(|| "RDP in-process runtime stopped unexpectedly".to_string());
                        handle_runtime_error(
                            &client,
                            &supervisor,
                            &lease,
                            &publisher,
                            &session,
                            &session_id,
                            &runtime,
                            &lease.worker_id,
                            message,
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
        schedule_auto_reconnect(client, app, session_id, session);
        return;
    }
    if !ended_with_error && is_active {
        session
            .update_state(DesktopConnectionState::Disconnected, None)
            .await;
        let _ = viewers.send_control(
            &session_id,
            DesktopViewerControlEventV2::status(
                session.snapshot().await,
                Some("RDP session closed".to_string()),
            ),
        );
        publisher.emit(
            &session_id,
            DesktopProtocol::Rdp,
            "status",
            Some(DesktopConnectionState::Disconnected),
            DesktopEventData {
                message: Some("RDP session closed".to_string()),
                ..DesktopEventData::default()
            },
        );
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
    publisher: &DesktopEventPublisher,
    session: &DesktopSessionHandle,
    session_id: &str,
    runtime: &Arc<DashMap<String, RdpSessionState>>,
    run_id: &str,
    message: String,
) {
    if !is_active_runtime(runtime, session_id, run_id) {
        return;
    }
    let _ = supervisor.mark_error(lease, Some(message.clone()));
    session.mark_runtime_error(Some(message.clone())).await;
    session
        .update_state(DesktopConnectionState::Error, Some(message.clone()))
        .await;
    if client.viewers.is_attached(session_id) {
        let _ = client.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state(
                session.snapshot().await,
                Some(message.clone()),
            ),
        );
    }
    publisher.emit(
        session_id,
        DesktopProtocol::Rdp,
        "error",
        Some(DesktopConnectionState::Error),
        DesktopEventData {
            message: Some(message),
            ..DesktopEventData::default()
        },
    );
}

fn schedule_auto_reconnect(
    client: RdpClient,
    app: AppHandle,
    session_id: String,
    session: DesktopSessionHandle,
) {
    tokio::spawn(async move {
        let publisher = DesktopEventPublisher::new(app.clone());

        for (attempt_index, delay) in AUTO_RECONNECT_BACKOFF.iter().enumerate() {
            if client.requests.get(&session_id).is_none()
                || client.runtime.get(&session_id).is_some()
            {
                return;
            }

            session.mark_reconnect_attempt().await;
            session
                .update_state(DesktopConnectionState::Reconnecting, None)
                .await;
            let reconnect_message = format!(
                "RDP runtime lost, retry {}/{} in {}s",
                attempt_index + 1,
                AUTO_RECONNECT_BACKOFF.len(),
                delay.as_secs()
            );
            let capabilities = session.snapshot().await.capabilities;
            let _ = client
                .push_viewer_runtime_state(&session_id, Some(reconnect_message.clone()))
                .await;
            let _ = client
                .push_viewer_status(&session_id, Some(reconnect_message.clone()))
                .await;
            publisher.emit(
                &session_id,
                DesktopProtocol::Rdp,
                "status",
                Some(DesktopConnectionState::Reconnecting),
                DesktopEventData {
                    message: Some(reconnect_message),
                    capabilities: Some(capabilities),
                    ..DesktopEventData::default()
                },
            );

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

        let message = format!(
            "RDP automatic reconnect exhausted after {} attempts",
            AUTO_RECONNECT_BACKOFF.len()
        );
        let capabilities = session.snapshot().await.capabilities;
        session.mark_runtime_error(Some(message.clone())).await;
        session
            .update_state(DesktopConnectionState::Error, Some(message.clone()))
            .await;
        let _ = client
            .push_viewer_runtime_state(&session_id, Some(message.clone()))
            .await;
        let _ = client
            .push_viewer_status(&session_id, Some(message.clone()))
            .await;
        publisher.emit(
            &session_id,
            DesktopProtocol::Rdp,
            "error",
            Some(DesktopConnectionState::Error),
            DesktopEventData {
                message: Some(message),
                capabilities: Some(capabilities),
                ..DesktopEventData::default()
            },
        );
    });
}
