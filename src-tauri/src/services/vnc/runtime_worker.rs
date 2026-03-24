use std::sync::{Arc, RwLock as StdRwLock};

use tokio::sync::mpsc;

use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopSessionHandle, DesktopSupervisor, DesktopSupervisorLease, DesktopViewerControlEventV2,
    DesktopWorkerChild, DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind, DesktopWorkerHello,
    DesktopWorkerLaunchRequest, DesktopWorkerState,
};
use crate::services::vnc::framebuffer::{FramebufferUpdate, VncFramebuffer};
use crate::services::vnc::VncClient;

pub(crate) async fn spawn_vnc_worker_bridge(
    client: VncClient,
    supervisor: DesktopSupervisor,
    lease: DesktopSupervisorLease,
    session: DesktopSessionHandle,
    request: &crate::services::vnc::config::VncSessionRequest,
) -> crate::errors::Result<mpsc::UnboundedSender<DesktopWorkerEnvelope>> {
    let launch = DesktopWorkerLaunchRequest::new(lease.session_id.clone(), "vnc")
        .with_worker_id(lease.worker_id.clone());
    let mut worker = DesktopWorkerChild::spawn_current_exe(launch)?;
    let (worker_tx, mut worker_rx) = mpsc::unbounded_channel::<DesktopWorkerEnvelope>();

    worker.send(
        &DesktopWorkerEnvelope::new(
            DesktopWorkerEnvelopeKind::ConfigureSession,
            lease.session_id.clone(),
        )
        .with_message(format!(
            "vnc runtime bootstrap for {}:{}",
            request.connection.host, request.connection.port
        )),
    )?;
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
                        degrade_vnc_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("VNC child worker command send failed: {error}"),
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
                            handle_vnc_worker_envelope(
                                &client,
                                &supervisor,
                                &lease,
                                &session,
                                envelope,
                            )
                            .await;
                        }
                        Some(Err(error)) => {
                            degrade_vnc_worker_bridge(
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
                                    "VNC child worker exited unexpectedly with status {status}"
                                ),
                                Ok(None) => "VNC child worker stdout closed unexpectedly".to_string(),
                                Err(error) => format!(
                                    "VNC child worker exit status check failed: {error}"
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
                        degrade_vnc_worker_bridge(
                            &client,
                            &supervisor,
                            &lease,
                            &session,
                            format!("VNC child worker wait failed: {error}"),
                        )
                        .await;
                        break;
                    }
                }
            }
        }

        if let Some(message) = unexpected_exit_message {
            degrade_vnc_worker_bridge(&client, &supervisor, &lease, &session, message).await;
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

pub(super) fn emit_vnc_worker_command(
    client: &VncClient,
    session_id: &str,
    kind: DesktopWorkerEnvelopeKind,
    message: impl Into<String>,
) -> crate::errors::Result<()> {
    client.send_worker_envelope(
        session_id,
        DesktopWorkerEnvelope::new(kind, session_id).with_message(message),
    )
}

async fn handle_vnc_worker_envelope(
    client: &VncClient,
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
                        Some(format!("VNC child worker {} ready", hello.worker_id)),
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
        DesktopWorkerEnvelopeKind::Error => {
            let message = envelope
                .message
                .unwrap_or_else(|| "VNC child worker reported an error".to_string());
            degrade_vnc_worker_bridge(client, supervisor, lease, session, message).await;
        }
        _ => {}
    }
}

async fn degrade_vnc_worker_bridge(
    client: &VncClient,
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

pub(super) async fn emit_local_cursor_update(
    client: &VncClient,
    session: &DesktopSessionHandle,
    session_id: &str,
    framebuffer: &VncFramebuffer,
    update: &FramebufferUpdate,
    cursor_mode: crate::protocols::shared::desktop::VncCursorMode,
    cursor_metadata: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopCursorMetadata>>,
    >,
    cursor_shape_record: &Arc<
        StdRwLock<Option<crate::protocols::shared::desktop::DesktopFrameRecordV2>>,
    >,
) -> Result<u64> {
    if !matches!(
        cursor_mode,
        crate::protocols::shared::desktop::VncCursorMode::Local
    ) {
        return Ok(0);
    }
    if update.cursor_shape.is_none() && update.cursor_position.is_none() {
        return Ok(0);
    }

    let Some(metadata) = framebuffer.cursor_metadata() else {
        if let Ok(mut guard) = cursor_metadata.write() {
            *guard = None;
        }
        if let Ok(mut guard) = cursor_shape_record.write() {
            *guard = None;
        }
        return Ok(0);
    };

    if let Ok(mut guard) = cursor_metadata.write() {
        *guard = Some(metadata.clone());
    }

    if client.viewers.is_attached(session_id) {
        client.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::cursor(session.snapshot().await, metadata),
        )?;
    }

    if update.cursor_shape.is_none() {
        return Ok(0);
    }

    let Some(record) = framebuffer.cursor_record() else {
        return Ok(0);
    };
    let payload_bytes = record.encoded_len() as u64;

    if let Ok(mut guard) = cursor_shape_record.write() {
        *guard = Some(record.clone());
    }

    if client.viewers.is_attached(session_id) {
        client
            .viewers
            .send_frame_record(session_id, &record)
            .await?;
    }

    Ok(payload_bytes)
}
