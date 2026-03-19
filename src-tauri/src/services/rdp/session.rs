use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopConnectionRequest, DesktopConnectionState,
    DesktopEventData, DesktopEventPublisher, DesktopProtocol, DesktopRendererInfo, DesktopSession,
    DesktopSessionHandle, DesktopSessionMetadata, DesktopSessionMetrics, DesktopSessionSnapshot,
    DesktopTransportStats, DesktopWorkerRuntimeKind, DesktopWorkerState, RdpConnectOptions,
};
use crate::utils;

use super::probe::probe_rdp;
use super::runtime::{
    emit_runtime_frame, run_rdp_loop, spawn_rdp_worker_bridge, RdpInputEvent, RdpSessionState,
};
use super::transport::{connect_status_message, route_kind, route_label};
use super::{RdpClient, RdpSessionInfo, DEFAULT_RDP_TARGET_FPS, DESKTOP_CONNECT_TIMEOUT};

impl RdpClient {
    pub async fn connect(
        &self,
        app: &AppHandle,
        options: RdpConnectOptions,
    ) -> Result<RdpSessionInfo> {
        let session_id = utils::generate_id();
        let request = DesktopConnectionRequest {
            host: options.host.clone(),
            port: options.port,
            username: Some(options.username.clone()),
            password: options.password.clone(),
            proxy: options.proxy.clone(),
            width: options.display.width,
            height: options.display.height,
            fullscreen: options.fullscreen,
            target_fps: DEFAULT_RDP_TARGET_FPS,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: crate::protocols::shared::desktop::DesktopPerformanceProfile::default(),
            clipboard: options.clipboard,
            local_drive_mapping: options.local_drive_mapping,
            smart_acceleration: options.smart_acceleration,
            transport_priority: options.transport_priority,
            quic_enabled: options.quic_enabled,
            nat_mode: options.nat_mode,
            stun_servers: options.stun_servers,
            turn_servers: options.turn_servers,
            relay_endpoint: options.relay_endpoint,
            relay_token: options.relay_token,
        };
        let route_label = route_label(&request);

        let session = DesktopSessionHandle::new(DesktopSession {
            metadata: DesktopSessionMetadata {
                session_id: session_id.clone(),
                protocol: DesktopProtocol::Rdp,
                host: options.host,
                port: options.port,
                route_label: Some(route_label),
                width: options.display.width,
                height: options.display.height,
                fullscreen: options.fullscreen,
                display_paused: false,
                target_fps: DEFAULT_RDP_TARGET_FPS,
                bandwidth_mode: DesktopBandwidthMode::Unlimited,
                bandwidth_limit_kib: 0,
                username: Some(options.username),
                security: None,
            },
            state: DesktopConnectionState::Connecting,
            capabilities: build_capabilities(
                options.clipboard,
                options.local_drive_mapping,
                options.smart_acceleration,
            ),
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
            profile: request.profile,
            renderer: DesktopRendererInfo::default(),
            worker_state: DesktopWorkerState::Starting,
            transport: DesktopTransportStats {
                route_kind: Some(route_kind(&request).to_string()),
                ..DesktopTransportStats::default()
            },
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            clipboard_text: None,
        });

        self.requests.insert(session_id.clone(), request.clone());
        self.sessions.insert(session.clone());
        self.run_probe(app, &session_id, session, request).await?;

        Ok(RdpSessionInfo { session_id })
    }

    pub async fn reconnect(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let request = self.request(session_id)?;
        let session = self.sessions.get(session_id)?;
        session.mark_reconnect_attempt().await;
        session
            .update_state(DesktopConnectionState::Reconnecting, None)
            .await;
        let _ = self
            .push_viewer_worker_state(
                session_id,
                Some("Manual RDP reconnect requested".to_string()),
            )
            .await;
        let _ = self
            .push_viewer_status(
                session_id,
                Some("Manual RDP reconnect requested".to_string()),
            )
            .await;
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(RdpInputEvent::Close);
            let _ = state.worker_tx.send(
                crate::protocols::shared::desktop::DesktopWorkerEnvelope::new(
                    crate::protocols::shared::desktop::DesktopWorkerEnvelopeKind::CloseSession,
                    session_id,
                )
                .with_message("manual reconnect requested"),
            );
        }
        self.run_probe(app, session_id, session, request).await
    }

    pub async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(RdpInputEvent::Close);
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
                DesktopProtocol::Rdp,
                "status",
                Some(DesktopConnectionState::Disconnected),
                DesktopEventData {
                    message: Some("RDP session closed".to_string()),
                    ..DesktopEventData::default()
                },
            );
            let _ = self
                .push_viewer_status(session_id, Some("RDP session closed".to_string()))
                .await;
        }
        self.viewers.detach(session_id);
        let _ = self.sessions.remove(session_id);
        self.requests.remove(session_id);
        self.probes.remove(session_id);
        Ok(())
    }

    pub async fn get_session_snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        Ok(self.sessions.get(session_id)?.snapshot().await)
    }

    #[must_use]
    pub fn has_session(&self, session_id: &str) -> bool {
        self.sessions.contains(session_id)
    }

    pub(super) async fn run_probe(
        &self,
        app: &AppHandle,
        session_id: &str,
        session: DesktopSessionHandle,
        request: DesktopConnectionRequest,
    ) -> Result<()> {
        let publisher = DesktopEventPublisher::new(app.clone());
        let capabilities = build_capabilities(
            request.clipboard,
            request.local_drive_mapping,
            request.smart_acceleration,
        );
        session
            .update_route_label(Some(route_label(&request)))
            .await;
        session
            .update_route_kind(route_kind(&request).to_string())
            .await;
        publisher.emit(
            session_id,
            DesktopProtocol::Rdp,
            "status",
            Some(DesktopConnectionState::Connecting),
            DesktopEventData {
                message: Some(connect_status_message(&request)),
                capabilities: Some(capabilities.clone()),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(session_id, Some(connect_status_message(&request)))
            .await;

        match probe_rdp(
            &request.host,
            request.port,
            request.proxy.as_ref(),
            DESKTOP_CONNECT_TIMEOUT,
        )
        .await
        {
            Ok(probe) => {
                self.probes.insert(session_id.to_string(), probe.clone());
                session
                    .update_network_quality(probe.round_trip_ms, 0.0, 0.0)
                    .await;
                session.mark_connected().await;
                session
                    .update_state(DesktopConnectionState::Ready, None)
                    .await;
                let _ = self
                    .push_viewer_status(
                        session_id,
                        Some(format!(
                            "RDP negotiation ready ({})",
                            probe.security_protocol
                        )),
                    )
                    .await;
                let lease = self
                    .supervisor
                    .activate(session_id, &session, DesktopWorkerRuntimeKind::ChildProcess)
                    .await;
                let worker_tx = spawn_rdp_worker_bridge(
                    self.clone(),
                    self.supervisor.clone(),
                    lease.clone(),
                    session.clone(),
                    &request,
                )
                .await?;
                let (input_tx, input_rx) = mpsc::unbounded_channel();
                self.runtime.insert(
                    session_id.to_string(),
                    RdpSessionState {
                        run_id: lease.worker_id.clone(),
                        input_tx,
                        worker_tx,
                    },
                );
                let _ = self
                    .push_viewer_worker_state(
                        session_id,
                        Some(format!("RDP worker {} activated", lease.generation)),
                    )
                    .await;
                let runtime = self.runtime.clone();
                let probes = self.probes.clone();
                let viewers = self.viewers.clone();
                let supervisor = self.supervisor.clone();
                let app = app.clone();
                let session_for_task = session.clone();
                let request_for_task = request.clone();
                let session_id_for_task = session_id.to_string();
                let client = self.clone();
                tokio::spawn(async move {
                    run_rdp_loop(
                        client,
                        app,
                        lease,
                        session_id_for_task,
                        session_for_task,
                        request_for_task,
                        runtime,
                        probes,
                        viewers,
                        supervisor,
                        input_rx,
                    )
                    .await;
                });
                publisher.emit(
                    session_id,
                    DesktopProtocol::Rdp,
                    "status",
                    Some(DesktopConnectionState::Ready),
                    DesktopEventData {
                        message: Some(format!(
                            "RDP negotiation ready ({})",
                            probe.security_protocol
                        )),
                        capabilities: Some(capabilities),
                        ..DesktopEventData::default()
                    },
                );
            }
            Err(error) => {
                let message = error.to_string();
                session.mark_runtime_error(Some(message.clone())).await;
                session
                    .update_state(DesktopConnectionState::Error, Some(message.clone()))
                    .await;
                let _ = self
                    .push_viewer_status(session_id, Some(message.clone()))
                    .await;
                emit_runtime_frame(
                    &self.viewers,
                    &session,
                    &request,
                    &self.probes,
                    Some(message.clone()),
                )
                .await?;
                publisher.emit(
                    session_id,
                    DesktopProtocol::Rdp,
                    "error",
                    Some(DesktopConnectionState::Error),
                    DesktopEventData {
                        message: Some(message),
                        capabilities: Some(capabilities),
                        ..DesktopEventData::default()
                    },
                );
            }
        }

        Ok(())
    }

    pub(super) fn request(&self, session_id: &str) -> Result<DesktopConnectionRequest> {
        self.requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))
    }
}

fn build_capabilities(
    clipboard: bool,
    local_drive_mapping: bool,
    smart_acceleration: bool,
) -> DesktopCapabilities {
    DesktopCapabilities {
        clipboard,
        resize: true,
        pointer_input: true,
        keyboard_input: true,
        local_drive_mapping,
        smart_acceleration,
    }
}
