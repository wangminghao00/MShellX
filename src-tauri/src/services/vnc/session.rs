use std::sync::Arc;
use std::sync::RwLock as StdRwLock;

use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopFailureKind,
    DesktopProtocol, DesktopRecoveryAction, DesktopRendererInfo, DesktopSecurityMetadata,
    DesktopSession, DesktopSessionHandle, DesktopSessionMetadata, DesktopSessionMetrics,
    DesktopSessionSnapshot, DesktopTransportStats, DesktopWorkerRuntimeKind, DesktopWorkerState,
    VncConnectOptions,
};
use crate::types::{redact_vnc_params, redact_vnc_value};
use crate::utils;

use super::config::VncSessionRequest;
use super::framebuffer::VncFramebuffer;
use super::protocol::{handshake_vnc, VncSessionInit};
use super::render::emit_placeholder_frame;
use super::runtime::{run_vnc_loop, schedule_auto_reconnect, security_from_observation};
use super::transport::{connect_status_message, connect_vnc_transport, route_kind, route_label};
use super::{VncClient, VncInputEvent, VncSessionInfo, VncSessionState, VncStartOutcome};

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
                vnc_params: Some(serde_json::Value::Object(
                    redact_vnc_params(&request.effective_params)
                        .iter()
                        .map(|(key, value)| (key.clone(), value.clone()))
                        .collect(),
                )),
                resolved_vnc_params: Some(redact_vnc_value(&serde_json::Value::Object(
                    request
                        .resolved_params
                        .iter()
                        .map(|(key, value)| (key.clone(), value.clone()))
                        .collect(),
                ))),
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
            negotiated_security: None,
            channel_states: vec![],
            surface_generation: 0,
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            last_failure_kind: None,
            action_required: None,
            clipboard_text: None,
            viewer_pressure_clear_streak: 0,
            last_frontend_dropped_frames: 0,
        });

        self.requests.insert(session_id.clone(), request.clone());
        self.sessions.insert(session.clone());
        let outcome = self
            .start_session(app, session_id.clone(), session.clone(), request.clone())
            .await?;
        if matches!(
            outcome,
            VncStartOutcome::Failed {
                kind: DesktopFailureKind::Transport,
                ..
            }
        ) && request.auto_reconnect
        {
            schedule_auto_reconnect(
                self.clone(),
                app.clone(),
                session_id.clone(),
                session,
                request,
            );
        }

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
        session.update_failure_context(None, None).await;
        let _ = self
            .push_viewer_runtime_state(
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
        }

        let _ = self
            .start_session(app, session_id.to_string(), session, request)
            .await?;
        Ok(())
    }

    pub async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(VncInputEvent::Close);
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
    ) -> Result<VncStartOutcome> {
        let publisher = DesktopEventPublisher::new(app.clone());
        let capabilities = request.desktop_capabilities();
        session
            .update_state(DesktopConnectionState::Connecting, None)
            .await;
        session.update_failure_context(None, None).await;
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

        let stream = match connect_vnc_transport(&request).await {
            Ok(stream) => stream,
            Err(error) => {
                let message = error.to_string();
                let outcome = self
                    .handle_start_failure(
                        &publisher,
                        &session_id,
                        &session,
                        &request,
                        &capabilities,
                        &message,
                        None,
                    )
                    .await;
                return Ok(outcome);
            }
        };

        match handshake_vnc(stream, &request, &self.trust).await {
            Ok(init) => {
                self.spawn_runtime(app, session_id, session, request, init)
                    .await?;
                Ok(VncStartOutcome::Connected)
            }
            Err(error) => {
                let message = error.to_string();
                let trust_observation = self.take_trust_observation(&request);
                let outcome = self
                    .handle_start_failure(
                        &publisher,
                        &session_id,
                        &session,
                        &request,
                        &capabilities,
                        &message,
                        trust_observation.as_ref(),
                    )
                    .await;
                Ok(outcome)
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
            .activate(&session_id, &session, DesktopWorkerRuntimeKind::InProcess)
            .await;
        let cursor_metadata = Arc::new(StdRwLock::new(None));
        let cursor_shape_record = Arc::new(StdRwLock::new(None));
        let framebuffer = Arc::new(StdRwLock::new(VncFramebuffer::new(init.width, init.height)));
        self.runtime.insert(
            session_id.clone(),
            VncSessionState {
                run_id: lease.worker_id.clone(),
                input_tx,
                cursor_metadata: cursor_metadata.clone(),
                cursor_shape_record: cursor_shape_record.clone(),
                framebuffer: framebuffer.clone(),
                cursor_mode: request.cursor_mode,
            },
        );
        let _ = self
            .push_viewer_runtime_state(
                &session_id,
                Some(format!("VNC runtime {} activated", lease.generation)),
            )
            .await;

        let publisher = DesktopEventPublisher::new(app.clone());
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
                framebuffer,
                cursor_metadata,
                cursor_shape_record,
            )
            .await;
        });

        Ok(())
    }

    async fn handle_start_failure(
        &self,
        publisher: &DesktopEventPublisher,
        session_id: &str,
        session: &DesktopSessionHandle,
        request: &VncSessionRequest,
        capabilities: &crate::protocols::shared::desktop::DesktopCapabilities,
        raw_message: &str,
        trust_observation: Option<&crate::services::vnc::VncTrustObservation>,
    ) -> VncStartOutcome {
        let (kind, action_required) = classify_start_failure(request, raw_message, trust_observation);
        let message = normalize_start_failure_message(kind, raw_message);

        if let Some(observation) = trust_observation {
            session
                .update_security(Some(security_from_observation(
                    request,
                    "VNC security handshake failed",
                    observation,
                )))
                .await;
        }
        session
            .update_state(DesktopConnectionState::Error, Some(message.clone()))
            .await;
        session
            .update_failure_context(Some(kind), Some(action_required))
            .await;
        emit_placeholder_frame(
            &self.viewers,
            session,
            request,
            "VNC connection failed",
            &[("Error", message.clone())],
        )
        .await;
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "error",
            Some(DesktopConnectionState::Error),
            DesktopEventData {
                message: Some(message.clone()),
                capabilities: Some(capabilities.clone()),
                ..DesktopEventData::default()
            },
        );
        let _ = self.push_viewer_status(session_id, Some(message.clone())).await;
        if matches!(kind, DesktopFailureKind::Trust) {
            let _ = self.push_viewer_trust(session_id).await;
        }

        VncStartOutcome::Failed {
            kind,
            action_required,
        }
    }
}

fn classify_start_failure(
    request: &VncSessionRequest,
    message: &str,
    trust_observation: Option<&crate::services::vnc::VncTrustObservation>,
) -> (DesktopFailureKind, DesktopRecoveryAction) {
    if let Some(observation) = trust_observation {
        let action_required = if observation.validation.starts_with("rsa-aes") {
            DesktopRecoveryAction::ApproveFingerprint
        } else if matches!(
            request.encryption_policy,
            crate::protocols::shared::desktop::VncEncryptionPolicy::RequireX509
        ) || observation.validation.contains("certificate")
        {
            DesktopRecoveryAction::ImportCustomCa
        } else {
            DesktopRecoveryAction::ApproveFingerprint
        };
        return (DesktopFailureKind::Trust, action_required);
    }

    let lower = message.trim().to_ascii_lowercase();
    if is_auth_failure_message(&lower) {
        return (
            DesktopFailureKind::Auth,
            DesktopRecoveryAction::PromptPassword,
        );
    }
    if is_protocol_failure_message(&lower) {
        return (DesktopFailureKind::Protocol, DesktopRecoveryAction::None);
    }
    (
        DesktopFailureKind::Transport,
        DesktopRecoveryAction::ManualRetry,
    )
}

fn is_auth_failure_message(lower: &str) -> bool {
    [
        "password required for vnc authentication",
        "vnc password is required",
        "vnc authentication failed",
        "too many security failures",
        "authentication failed",
        "access denied",
        "logon failed",
        "invalid password",
        "too many attempts",
        "authentication rejected",
    ]
    .iter()
    .any(|pattern| lower.contains(pattern))
}

fn is_protocol_failure_message(lower: &str) -> bool {
    [
        "unsupported vnc",
        "unsupported rfb",
        "illegal vnc",
        "invalid vnc",
        "decode vnc",
        "read vnc desktop name length failed",
        "unsupported vencrypt",
        "unsupported tight",
        "unsupported desktop window protocol",
    ]
    .iter()
    .any(|pattern| lower.contains(pattern))
}

fn normalize_start_failure_message(kind: DesktopFailureKind, raw_message: &str) -> String {
    if !matches!(kind, DesktopFailureKind::Auth) {
        return raw_message.to_string();
    }

    let lower = raw_message.trim().to_ascii_lowercase();
    if lower.contains("password required for vnc authentication")
        || lower.contains("vnc password is required")
    {
        return "Password required for VNC authentication".to_string();
    }

    let reason = raw_message
        .trim()
        .strip_prefix("VNC authentication failed: ")
        .or_else(|| raw_message.trim().strip_prefix("VNC server rejected connection: "))
        .unwrap_or(raw_message.trim());
    format!("VNC authentication rejected by server: {reason}")
}
