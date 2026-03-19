use std::sync::Arc;
use std::sync::RwLock as StdRwLock;

use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
    DesktopRendererInfo, DesktopSecurityMetadata, DesktopSession, DesktopSessionHandle,
    DesktopSessionMetadata, DesktopSessionMetrics, DesktopSessionSnapshot, DesktopTransportStats,
    DesktopWorkerRuntimeKind, DesktopWorkerState, VncConnectOptions,
};
use crate::utils;

use super::config::VncSessionRequest;
use super::protocol::{handshake_vnc, VncSessionInit};
use super::render::emit_placeholder_frame;
use super::runtime::{run_vnc_loop, security_from_observation, spawn_vnc_worker_bridge};
use super::transport::{connect_status_message, connect_vnc_transport, route_kind, route_label};
use super::{VncClient, VncInputEvent, VncSessionInfo, VncSessionState};

impl VncClient {
    pub async fn connect(
        &self,
        app: &AppHandle,
        options: VncConnectOptions,
    ) -> Result<VncSessionInfo> {
        let session_id = utils::generate_id();
        let request = VncSessionRequest::from_options(options);

        let session = DesktopSessionHandle::new(DesktopSession {
            metadata: DesktopSessionMetadata {
                session_id: session_id.clone(),
                protocol: DesktopProtocol::Vnc,
                host: request.connection.host.clone(),
                port: request.connection.port,
                route_label: Some(route_label(&request)),
                width: request.connection.width,
                height: request.connection.height,
                fullscreen: request.connection.fullscreen,
                display_paused: false,
                target_fps: request.policy.target_fps,
                bandwidth_mode: request.policy.bandwidth_mode,
                bandwidth_limit_kib: request.policy.bandwidth_limit_kib,
                username: request.connection.username.clone(),
                security: Some(DesktopSecurityMetadata {
                    transport: "tcp".to_string(),
                    security_label: "pending".to_string(),
                    tls_mode: Some(request.encryption_policy.label().to_string()),
                    tls_active: false,
                    tls_server_name: request.tls_server_name.clone(),
                    tls_protocol_version: None,
                    tls_cipher_suite: None,
                    tls_validation: None,
                    peer_certificate_count: 0,
                    peer_certificate_fingerprint_sha256: None,
                }),
            },
            state: DesktopConnectionState::Connecting,
            capabilities: request.desktop_capabilities(),
            metrics: DesktopSessionMetrics {
                started_at: utils::unix_timestamp_ms() as i64,
                connected_at: None,
                frame_count: 0,
                render_bytes: 0,
                last_frame_bytes: 0,
                average_frame_bytes: 0,
                average_fps: 0.0,
                reconnect_count: 0,
                error_count: 0,
            },
            profile: request.connection.profile,
            renderer: DesktopRendererInfo::default(),
            worker_state: DesktopWorkerState::Starting,
            transport: DesktopTransportStats {
                route_kind: Some(route_kind(&request)),
                ..DesktopTransportStats::default()
            },
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            clipboard_text: None,
        });

        self.requests.insert(session_id.clone(), request.clone());
        self.sessions.insert(session.clone());
        self.start_session(app, session_id.clone(), session, request)
            .await?;

        Ok(VncSessionInfo { session_id })
    }

    pub async fn reconnect(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let session = self.sessions.get(session_id)?;
        session
            .update_state(DesktopConnectionState::Reconnecting, None)
            .await;
        let _ = self
            .push_viewer_worker_state(
                session_id,
                Some("Manual VNC reconnect requested".to_string()),
            )
            .await;
        let _ = self
            .push_viewer_status(
                session_id,
                Some("Manual VNC reconnect requested".to_string()),
            )
            .await;

        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(VncInputEvent::Close);
            let _ = state.worker_tx.send(
                crate::protocols::shared::desktop::DesktopWorkerEnvelope::new(
                    crate::protocols::shared::desktop::DesktopWorkerEnvelopeKind::CloseSession,
                    session_id,
                )
                .with_message("manual reconnect requested"),
            );
        }

        self.start_session(app, session_id.to_string(), session, request)
            .await
    }

    pub async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(VncInputEvent::Close);
            let _ = state.worker_tx.send(
                crate::protocols::shared::desktop::DesktopWorkerEnvelope::new(
                    crate::protocols::shared::desktop::DesktopWorkerEnvelopeKind::CloseSession,
                    session_id,
                )
                .with_message("session closed"),
            );
        }
        if let Ok(session) = self.sessions.get(session_id) {
            session
                .update_state(DesktopConnectionState::Disconnected, None)
                .await;
            session.update_viewer_attached(false).await;
            let publisher = DesktopEventPublisher::new(app.clone());
            publisher.emit(
                session_id,
                DesktopProtocol::Vnc,
                "status",
                Some(DesktopConnectionState::Disconnected),
                DesktopEventData {
                    message: Some("VNC session closed".to_string()),
                    ..DesktopEventData::default()
                },
            );
            let _ = self
                .push_viewer_status(session_id, Some("VNC session closed".to_string()))
                .await;
        }
        self.viewers.detach(session_id);
        let _ = self.sessions.remove(session_id);
        self.requests.remove(session_id);
        Ok(())
    }

    pub async fn get_session_snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        Ok(self.sessions.get(session_id)?.snapshot().await)
    }

    #[must_use]
    pub fn has_session(&self, session_id: &str) -> bool {
        self.sessions.contains(session_id)
    }

    pub(super) async fn start_session(
        &self,
        app: &AppHandle,
        session_id: String,
        session: DesktopSessionHandle,
        request: VncSessionRequest,
    ) -> Result<()> {
        let publisher = DesktopEventPublisher::new(app.clone());
        let capabilities = request.desktop_capabilities();
        session
            .update_state(DesktopConnectionState::Connecting, None)
            .await;
        session
            .update_route_label(Some(route_label(&request)))
            .await;
        session.update_route_kind(route_kind(&request)).await;
        let _ = self
            .push_viewer_status(&session_id, Some(connect_status_message(&request)))
            .await;
        publisher.emit(
            &session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(DesktopConnectionState::Connecting),
            DesktopEventData {
                message: Some(connect_status_message(&request)),
                capabilities: Some(capabilities.clone()),
                ..DesktopEventData::default()
            },
        );

        let stream = connect_vnc_transport(&request).await?;

        match handshake_vnc(stream, &request, &self.trust).await {
            Ok(init) => {
                self.spawn_runtime(app, session_id, session, request, init)
                    .await
            }
            Err(error) => {
                let message = error.to_string();
                if let Some(observation) = self.take_trust_observation(&request) {
                    session
                        .update_security(Some(security_from_observation(
                            &request,
                            "TLS handshake failed",
                            &observation,
                        )))
                        .await;
                }
                session
                    .update_state(DesktopConnectionState::Error, Some(message.clone()))
                    .await;
                emit_placeholder_frame(
                    &self.viewers,
                    &session,
                    &request,
                    "VNC handshake failed",
                    &[("Error", message.clone())],
                )
                .await;
                publisher.emit(
                    &session_id,
                    DesktopProtocol::Vnc,
                    "error",
                    Some(DesktopConnectionState::Error),
                    DesktopEventData {
                        message: Some(message.clone()),
                        capabilities: Some(capabilities),
                        ..DesktopEventData::default()
                    },
                );
                let _ = self
                    .push_viewer_status(&session_id, Some(message.clone()))
                    .await;
                let _ = self.push_viewer_trust(&session_id).await;
                Ok(())
            }
        }
    }

    async fn spawn_runtime(
        &self,
        app: &AppHandle,
        session_id: String,
        session: DesktopSessionHandle,
        request: VncSessionRequest,
        init: VncSessionInit,
    ) -> Result<()> {
        session.update_dimensions(init.width, init.height).await;
        session
            .update_security(Some(DesktopSecurityMetadata {
                transport: init.security.transport.clone(),
                security_label: init.security.security_label.clone(),
                tls_mode: Some(init.security.tls_mode.clone()),
                tls_active: init.security.tls_active,
                tls_server_name: init.security.tls_server_name.clone(),
                tls_protocol_version: init.security.tls_protocol_version.clone(),
                tls_cipher_suite: init.security.tls_cipher_suite.clone(),
                tls_validation: init.security.tls_validation.clone(),
                peer_certificate_count: init.security.peer_certificate_count,
                peer_certificate_fingerprint_sha256: init
                    .security
                    .peer_certificate_fingerprint_sha256
                    .clone(),
            }))
            .await;
        session.mark_connected().await;
        session
            .update_state(DesktopConnectionState::Ready, None)
            .await;
        let _ = self.push_viewer_trust(&session_id).await;
        let _ = self
            .push_viewer_status(&session_id, Some("Desktop runtime connected".to_string()))
            .await;

        let (input_tx, input_rx) = mpsc::unbounded_channel();
        let lease = self
            .supervisor
            .activate(
                &session_id,
                &session,
                DesktopWorkerRuntimeKind::ChildProcess,
            )
            .await;
        let worker_tx = spawn_vnc_worker_bridge(
            self.clone(),
            self.supervisor.clone(),
            lease.clone(),
            session.clone(),
            &request,
        )
        .await?;
        let cursor_metadata = Arc::new(StdRwLock::new(None));
        let cursor_shape_record = Arc::new(StdRwLock::new(None));
        self.runtime.insert(
            session_id.clone(),
            VncSessionState {
                run_id: lease.worker_id.clone(),
                input_tx,
                worker_tx,
                cursor_metadata: cursor_metadata.clone(),
                cursor_shape_record: cursor_shape_record.clone(),
            },
        );
        let _ = self
            .push_viewer_worker_state(
                &session_id,
                Some(format!("VNC worker {} activated", lease.generation)),
            )
            .await;

        let publisher = DesktopEventPublisher::new(app.clone());
        emit_placeholder_frame(
            &self.viewers,
            &session,
            &request,
            "VNC handshake complete",
            &[
                ("Desktop", init.name.clone()),
                ("Security", init.security_label.clone()),
                ("Transport", init.security.transport.clone()),
                (
                    "TLS Server Name",
                    init.security
                        .tls_server_name
                        .clone()
                        .unwrap_or_else(|| "--".to_string()),
                ),
                (
                    "TLS Protocol",
                    init.security
                        .tls_protocol_version
                        .clone()
                        .unwrap_or_else(|| "--".to_string()),
                ),
                ("Resolution", format!("{}x{}", init.width, init.height)),
                ("Requested Pixel Format", init.pixel_format.label()),
                ("Server Pixel Format", init.server_pixel_format.label()),
            ],
        )
        .await;
        publisher.emit(
            &session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(DesktopConnectionState::Ready),
            DesktopEventData {
                message: Some("Desktop runtime connected".to_string()),
                capabilities: Some(request.desktop_capabilities()),
                ..DesktopEventData::default()
            },
        );

        let runtime = self.runtime.clone();
        let app = app.clone();
        let client = self.clone();
        let supervisor = self.supervisor.clone();
        tokio::spawn(async move {
            run_vnc_loop(
                client,
                app,
                lease,
                session_id,
                session,
                request,
                init,
                input_rx,
                runtime,
                supervisor,
                cursor_metadata,
                cursor_shape_record,
            )
            .await;
        });

        Ok(())
    }
}
