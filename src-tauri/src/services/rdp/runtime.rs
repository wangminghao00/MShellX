use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::mpsc;
use tokio::time::{interval, sleep, MissedTickBehavior};

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopConnectionState, DesktopEventData, DesktopEventPublisher,
    DesktopFrameRecordV2, DesktopProtocol, DesktopSessionHandle, DesktopSupervisor,
    DesktopSupervisorLease, DesktopViewerControlEventV2, DesktopViewerRegistry, DesktopWorkerChild,
    DesktopWorkerClipboardPayload, DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind,
    DesktopWorkerFramePayload, DesktopWorkerHello, DesktopWorkerLaunchRequest,
    DesktopWorkerSessionConfig, DesktopWorkerState,
};

use super::probe::{probe_rdp, RdpProbeResult};
use super::RdpClient;

const HEALTH_CHECK_INTERVAL: Duration = Duration::from_secs(20);
const HEALTH_CHECK_TIMEOUT: Duration = Duration::from_secs(5);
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
    pub worker_tx: mpsc::UnboundedSender<DesktopWorkerEnvelope>,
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
    viewers: DesktopViewerRegistry,
    supervisor: DesktopSupervisor,
    mut input_rx: mpsc::UnboundedReceiver<RdpInputEvent>,
) {
    let publisher = DesktopEventPublisher::new(app.clone());
    let mut health_interval = interval(HEALTH_CHECK_INTERVAL);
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
                    HEALTH_CHECK_TIMEOUT,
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
                        let _ = client.send_worker_envelope(
                            &session_id,
                            DesktopWorkerEnvelope::new(
                                DesktopWorkerEnvelopeKind::Input,
                                session_id.clone(),
                            )
                            .with_message(format!(
                                "pointer:{x}:{y}:buttons={buttons}"
                            )),
                        );
                    }
                    RdpInputEvent::Key { key, down } => {
                        if display_paused {
                            continue;
                        }
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_worker_envelope(
                            &session_id,
                            DesktopWorkerEnvelope::new(
                                DesktopWorkerEnvelopeKind::Input,
                                session_id.clone(),
                            )
                            .with_message(format!(
                                "key:{}:{key}",
                                if down { "down" } else { "up" }
                            )),
                        );
                    }
                    RdpInputEvent::Clipboard { text } => {
                        session.update_clipboard(text.clone()).await;
                        let _ = supervisor.heartbeat(&lease, &session).await;
                        let _ = client.send_worker_envelope(
                            &session_id,
                            DesktopWorkerEnvelope::new(
                                DesktopWorkerEnvelopeKind::Input,
                                session_id.clone(),
                            )
                            .with_message("clipboard sync")
                            .with_payload(&DesktopWorkerClipboardPayload { text: text.clone() })
                            .map_err(|error| {
                                crate::errors::AppError::Other(format!(
                                    "RDP worker clipboard encode failed: {error:?}"
                                ))
                            })
                            .unwrap_or_else(|_| {
                                DesktopWorkerEnvelope::new(
                                    DesktopWorkerEnvelopeKind::Input,
                                    session_id.clone(),
                                )
                                .with_message("clipboard sync")
                            }),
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
                        let _ = client.send_worker_envelope(
                            &session_id,
                            DesktopWorkerEnvelope::new(
                                DesktopWorkerEnvelopeKind::Refresh,
                                session_id.clone(),
                            )
                            .with_message("refresh"),
                        );
                    }
                    RdpInputEvent::Pause { paused } => {
                        display_paused = paused;
                        session.update_display_paused(paused).await;
                        let _ = client.send_worker_envelope(
                            &session_id,
                            DesktopWorkerEnvelope::new(
                                DesktopWorkerEnvelopeKind::Pause,
                                session_id.clone(),
                            )
                            .with_message(if paused {
                                "paused"
                            } else {
                                "resumed"
                            }),
                        );
                        if !paused {
                            let _ = supervisor.heartbeat(&lease, &session).await;
                        }
                    }
                    RdpInputEvent::Close => break,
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
    if ended_with_error && is_active {
        schedule_auto_reconnect(client, app, session_id, session, request);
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
    request: DesktopConnectionRequest,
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
                .push_viewer_worker_state(&session_id, Some(reconnect_message.clone()))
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
            .push_viewer_worker_state(&session_id, Some(message.clone()))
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

pub async fn spawn_rdp_worker_bridge(
    client: RdpClient,
    supervisor: DesktopSupervisor,
    lease: DesktopSupervisorLease,
    session: DesktopSessionHandle,
    request: &DesktopConnectionRequest,
) -> Result<mpsc::UnboundedSender<DesktopWorkerEnvelope>> {
    let launch = DesktopWorkerLaunchRequest::new(lease.session_id.clone(), "rdp")
        .with_worker_id(lease.worker_id.clone());
    let mut worker = DesktopWorkerChild::spawn_current_exe(launch)?;
    let (worker_tx, mut worker_rx) = mpsc::unbounded_channel::<DesktopWorkerEnvelope>();

    let config_payload = DesktopWorkerSessionConfig {
        width: request.width.max(1),
        height: request.height.max(1),
        target_fps: request.target_fps.max(1),
        host: Some(request.host.clone()),
        port: Some(request.port),
        username: request.username.clone(),
        password: request.password.clone(),
        proxy: request.proxy.clone(),
        clipboard: Some(request.clipboard),
    };
    let config_envelope = DesktopWorkerEnvelope::new(
        DesktopWorkerEnvelopeKind::ConfigureSession,
        lease.session_id.clone(),
    )
    .with_message(format!(
        "rdp supervisor bootstrap for {}:{}",
        request.host, request.port
    ))
    .with_payload(&config_payload)
    .map_err(|error| AppError::Other(format!("RDP worker config encode failed: {error:?}")))?;
    worker.send(&config_envelope)?;
    if session.snapshot().await.transport.viewer_attached {
        worker.send(&DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::AttachViewer,
            lease.session_id.clone(),
        ))?;
    }

    tokio::spawn(async move {
        let mut closing = false;
        let mut unexpected_exit_message = None;
        loop {
            tokio::select! {
                maybe_command = worker_rx.recv() => {
                    let Some(command) = maybe_command else { break; };
                    let is_close = matches!(command.kind, DesktopWorkerEnvelopeKind::CloseSession);
                    if let Err(error) = worker.send(&command) {
                        degrade_rdp_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("RDP child worker command send failed: {error}"),
                        )
                        .await;
                        break;
                    }
                    if is_close {
                        closing = true;
                    }
                }
                maybe_envelope = worker.recv() => {
                    match maybe_envelope {
                        Some(Ok(envelope)) => {
                            handle_rdp_worker_envelope(
                                &client,
                                &supervisor,
                                &lease,
                                &session,
                                envelope,
                            )
                            .await;
                        }
                        Some(Err(error)) => {
                            degrade_rdp_worker_bridge(
                                &client,
                                &supervisor,
                                &lease,
                                &session,
                                error,
                            )
                            .await;
                            break;
                        }
                        None => {
                            unexpected_exit_message = Some(match worker.try_wait() {
                                Ok(Some(status)) => format!(
                                    "RDP child worker exited unexpectedly with status {status}"
                                ),
                                Ok(None) => "RDP child worker stdout closed unexpectedly".to_string(),
                                Err(error) => format!(
                                    "RDP child worker exit status check failed: {error}"
                                ),
                            });
                            break;
                        }
                    }
                }
            }

            if closing {
                match worker.try_wait() {
                    Ok(Some(_)) => break,
                    Ok(None) => {}
                    Err(error) => {
                        degrade_rdp_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("RDP child worker wait failed: {error}"),
                        )
                        .await;
                        break;
                    }
                }
            }
        }

        if let Some(message) = unexpected_exit_message {
            degrade_rdp_worker_bridge(&client, &supervisor, &lease, &session, message).await;
        }

        if !closing {
            let _ = worker.close_session();
        }
        if matches!(worker.try_wait(), Ok(None)) {
            let _ = worker.kill();
        }
    });

    Ok(worker_tx)
}

async fn handle_rdp_worker_envelope(
    client: &RdpClient,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    envelope: DesktopWorkerEnvelope,
) {
    match envelope.kind {
        DesktopWorkerEnvelopeKind::Hello => {
            let Ok(hello) = envelope.parse_payload::<DesktopWorkerHello>() else {
                return;
            };
            if supervisor
                .observe_worker_hello(lease, session, &hello)
                .await
            {
                let _ = client
                    .push_viewer_worker_state(
                        &lease.session_id,
                        Some(format!("RDP child worker {} ready", hello.worker_id)),
                    )
                    .await;
            }
        }
        DesktopWorkerEnvelopeKind::Health => {
            let Ok(health) = envelope.parse_payload() else {
                return;
            };
            if supervisor
                .observe_worker_health(lease, session, &health)
                .await
                && client.viewers.is_attached(&lease.session_id)
            {
                let _ = client.push_viewer_metrics(&lease.session_id).await;
            }
        }
        DesktopWorkerEnvelopeKind::FramePayload => {
            let Ok(payload) = envelope.parse_payload::<DesktopWorkerFramePayload>() else {
                return;
            };
            let payload_bytes = payload.payload.len() as u64;
            if client.viewers.is_attached(&lease.session_id) {
                let _ = client
                    .viewers
                    .send_frame_bytes(&lease.session_id, payload.record_kind, payload.payload)
                    .await;
            }
            session
                .mark_frame(
                    payload_bytes,
                    0.0,
                    0.0,
                    Some("rdp-frame-payload".to_string()),
                )
                .await;
        }
        DesktopWorkerEnvelopeKind::Clipboard => {
            let Ok(payload) = envelope.parse_payload::<DesktopWorkerClipboardPayload>() else {
                return;
            };
            session.update_clipboard(payload.text.clone()).await;
            if client.viewers.is_attached(&lease.session_id) {
                let _ = client.viewers.send_control(
                    &lease.session_id,
                    DesktopViewerControlEventV2::clipboard(session.snapshot().await, payload.text),
                );
            }
        }
        DesktopWorkerEnvelopeKind::Error => {
            let message = envelope
                .message
                .unwrap_or_else(|| "RDP child worker reported an error".to_string());
            degrade_rdp_worker_bridge(client, supervisor, lease, session, message).await;
        }
        _ => {}
    }
}

async fn degrade_rdp_worker_bridge(
    client: &RdpClient,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    message: String,
) {
    let _ = supervisor.mark_error(lease, Some(message.clone()));
    session
        .update_worker_state(DesktopWorkerState::Degraded)
        .await;
    let _ = client
        .push_viewer_worker_state(&lease.session_id, Some(message))
        .await;
}

pub async fn emit_runtime_frame(
    viewers: &DesktopViewerRegistry,
    session: &DesktopSessionHandle,
    request: &DesktopConnectionRequest,
    probes: &Arc<DashMap<String, RdpProbeResult>>,
    subtitle_override: Option<String>,
) -> Result<()> {
    let snapshot = session.snapshot().await;
    let probe = probes
        .get(&snapshot.metadata.session_id)
        .map(|entry| entry.value().clone());
    let subtitle = subtitle_override.unwrap_or_else(|| {
        probe
            .as_ref()
            .map(|result| format!("Negotiated {}", result.security_protocol))
            .unwrap_or_else(|| "RDP negotiation pending".to_string())
    });
    let width = snapshot.metadata.width.max(1);
    let height = snapshot.metadata.height.max(1);

    if should_emit_placeholder_frame(snapshot.state, snapshot.worker_state) {
        if viewers.is_attached(&snapshot.metadata.session_id) {
            let reset = DesktopFrameRecordV2::SurfaceReset { width, height };
            viewers
                .send_frame_record(&snapshot.metadata.session_id, &reset)
                .await?;
            let frame = DesktopFrameRecordV2::FullFrame {
                width,
                height,
                rgba: build_placeholder_rgba(width, height, &subtitle, request, probe.as_ref()),
            };
            let payload_bytes = match &frame {
                DesktopFrameRecordV2::FullFrame { rgba, .. } => rgba.len() as u64,
                _ => 0,
            };
            viewers
                .send_frame_record(&snapshot.metadata.session_id, &frame)
                .await?;
            session
                .mark_frame(
                    payload_bytes,
                    0.0,
                    0.0,
                    Some("rdp-placeholder-fallback".to_string()),
                )
                .await;
        } else {
            session
                .mark_frame(0, 0.0, 0.0, Some("rdp-placeholder-fallback".to_string()))
                .await;
        }
    } else {
        session
            .mark_frame(0, 0.0, 0.0, Some("rdp-runtime-live".to_string()))
            .await;
    }

    let _ = viewers.send_control(
        &snapshot.metadata.session_id,
        DesktopViewerControlEventV2::metrics(session.snapshot().await),
    );
    Ok(())
}

fn should_emit_placeholder_frame(
    state: DesktopConnectionState,
    worker_state: DesktopWorkerState,
) -> bool {
    !matches!(
        (state, worker_state),
        (DesktopConnectionState::Ready, DesktopWorkerState::Running)
    )
}

fn build_placeholder_rgba(
    width: u16,
    height: u16,
    subtitle: &str,
    request: &DesktopConnectionRequest,
    probe: Option<&RdpProbeResult>,
) -> Vec<u8> {
    let mut rgba = vec![0_u8; usize::from(width) * usize::from(height) * 4];
    let accent = subtitle
        .bytes()
        .fold(0_u8, |sum, next| sum.wrapping_add(next))
        .max(32);
    for y in 0..usize::from(height) {
        for x in 0..usize::from(width) {
            let index = (y * usize::from(width) + x) * 4;
            let band = ((x / 32) + (y / 32)) % 2 == 0;
            rgba[index] = if band { 12 } else { 20 };
            rgba[index + 1] = if band { 28 } else { 42 };
            rgba[index + 2] = if band {
                56_u8.saturating_add(accent / 4)
            } else {
                80_u8.saturating_add(accent / 6)
            };
            rgba[index + 3] = 255;
        }
    }

    let stripe_width = usize::from(width).saturating_div(8).max(1);
    let offset = probe
        .map(|value| usize::from(value.supports_tls) + usize::from(value.supports_nla))
        .unwrap_or_default();
    for x in 0..usize::from(width) {
        let stripe = ((x / stripe_width) + offset) % 3;
        if stripe == 0 {
            for y in 0..usize::from(height.min(48)) {
                let index = (y * usize::from(width) + x) * 4;
                rgba[index] = 32;
                rgba[index + 1] = 118;
                rgba[index + 2] = 172;
            }
        }
    }

    let footer_rows = usize::from(height).saturating_sub(36);
    for y in footer_rows..usize::from(height) {
        for x in 0..usize::from(width) {
            let index = (y * usize::from(width) + x) * 4;
            rgba[index] = rgba[index].saturating_add(usize::from(request.clipboard) as u8 * 18);
            rgba[index + 1] =
                rgba[index + 1].saturating_add(usize::from(request.local_drive_mapping) as u8 * 22);
            rgba[index + 2] =
                rgba[index + 2].saturating_add(usize::from(request.smart_acceleration) as u8 * 18);
        }
    }

    rgba
}

#[cfg(test)]
mod tests {
    use super::should_emit_placeholder_frame;
    use crate::protocols::shared::desktop::{DesktopConnectionState, DesktopWorkerState};

    #[test]
    fn placeholder_is_suppressed_for_healthy_live_runtime() {
        assert!(!should_emit_placeholder_frame(
            DesktopConnectionState::Ready,
            DesktopWorkerState::Running
        ));
    }

    #[test]
    fn placeholder_is_allowed_for_non_live_or_non_ready_states() {
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Connecting,
            DesktopWorkerState::Starting
        ));
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Ready,
            DesktopWorkerState::Degraded
        ));
        assert!(should_emit_placeholder_frame(
            DesktopConnectionState::Reconnecting,
            DesktopWorkerState::Restarting
        ));
    }
}
