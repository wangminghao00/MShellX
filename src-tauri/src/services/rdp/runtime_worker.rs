use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopWorkerChild, DesktopWorkerClipboardPayload, DesktopWorkerEnvelope,
    DesktopWorkerEnvelopeKind, DesktopWorkerFramePayload, DesktopWorkerHello,
    DesktopWorkerLaunchRequest, DesktopWorkerSessionConfig, DesktopWorkerState,
};
use crate::services::rdp::RdpClient;

pub(crate) async fn spawn_rdp_worker_bridge(
    client: RdpClient,
    supervisor: crate::protocols::shared::desktop::DesktopSupervisor,
    lease: crate::protocols::shared::desktop::DesktopSupervisorLease,
    session: crate::protocols::shared::desktop::DesktopSessionHandle,
    request: &crate::protocols::shared::desktop::DesktopConnectionRequest,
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
    supervisor: &crate::protocols::shared::desktop::DesktopSupervisor,
    lease: &crate::protocols::shared::desktop::DesktopSupervisorLease,
    session: &crate::protocols::shared::desktop::DesktopSessionHandle,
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
                    crate::protocols::shared::desktop::DesktopViewerControlEventV2::clipboard(
                        session.snapshot().await,
                        payload.text,
                    ),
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
    supervisor: &crate::protocols::shared::desktop::DesktopSupervisor,
    lease: &crate::protocols::shared::desktop::DesktopSupervisorLease,
    session: &crate::protocols::shared::desktop::DesktopSessionHandle,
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
