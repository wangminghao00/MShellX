use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    decide_transport_route, decide_transport_route_for_target, DesktopBandwidthMode,
    DesktopCapabilities, DesktopChannelState, DesktopConnectionRequest, DesktopConnectionState,
    DesktopProtocol, DesktopRemoteResizeMode, DesktopRendererInfo, DesktopSecurityMetadata,
    DesktopSession, DesktopSessionHandle, DesktopSessionMetadata, DesktopSessionMetrics,
    DesktopSessionSnapshot, DesktopTransportStats, DesktopWorkerRuntimeKind, DesktopWorkerState, RdpConnectOptions,
    RuntimeErrorV3, runtime_error_args, validate_desktop_transport_support,
};
use crate::utils;

use super::local_runtime::spawn_rdp_local_runtime;
use super::probe::probe_rdp;
use super::runtime::{run_rdp_loop, RdpInputEvent, RdpSessionState};
use super::runtime_compatibility::validate_rdp_runtime_compatibility;
use super::transport::{route_kind, route_label};
use super::{RdpClient, RdpSessionInfo};

#[derive(Debug, Clone)]
struct SelectedRdpTarget {
    request: DesktopConnectionRequest,
    probe: super::probe::RdpProbeResult,
    route_kind: String,
    route_label: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct RdpTargetCandidate {
    host: String,
    port: u16,
    primary_target: bool,
}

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
            strict_remote_identity: options.strict_remote_identity,
            tls_server_name: options.tls_server_name.clone(),
            tls_validation: options.tls_validation.clone(),
            width: options.display.width,
            height: options.display.height,
            fullscreen: options.fullscreen,
            target_fps: options.target_fps.max(1),
            dynamic_resize: options.dynamic_resize,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: crate::protocols::shared::desktop::DesktopPerformanceProfile::default(),
            clipboard: options.clipboard,
            local_drive_mapping: options.local_drive_mapping,
            printer_redirect: options.printer_redirect,
            smart_acceleration: options.smart_acceleration,
            rdp_domain: (!options.domain.trim().is_empty()).then(|| options.domain.clone()),
            rdp_color_depth: options.color_depth.clone(),
            rdp_audio_mode: options.audio_mode.clone(),
            rdp_admin_mode: options.admin_mode,
            auto_reconnect: options.auto_reconnect,
            retry_max_attempts: options.retry_max_attempts,
            retry_backoff_base_ms: options.retry_backoff_base_ms,
            retry_backoff_max_ms: options.retry_backoff_max_ms,
            retry_jitter_ratio: options.retry_jitter_ratio,
            connect_timeout_ms: options.connect_timeout_ms,
            health_check_ms: options.health_check_ms,
            backup_targets: options.backup_targets,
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
                target_fps: options.target_fps.max(1),
                bandwidth_mode: DesktopBandwidthMode::Unlimited,
                bandwidth_limit_kib: 0,
                username: Some(options.username),
                security: None,
                vnc_params: None,
                resolved_vnc_params: None,
            },
            state: DesktopConnectionState::Connecting,
            capabilities: build_capabilities(
                options.clipboard,
                options.local_drive_mapping,
                options.smart_acceleration,
                options.dynamic_resize,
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
            negotiated_security: None,
            channel_states: vec![],
            surface_generation: 0,
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            last_runtime_error: None,
            last_failure_kind: None,
            action_required: None,
            clipboard_text: None,
            companion: crate::protocols::shared::desktop::DesktopCompanionState::default(),
            viewer_pressure_clear_streak: 0,
            last_frontend_dropped_frames: 0,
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
            .push_viewer_runtime_state(
                session_id,
                Some("desktop.status.rdpManualReconnectRequested".to_string()),
            )
            .await;
        let _ = self
            .push_viewer_status(
                session_id,
                Some("desktop.status.rdpManualReconnectRequested".to_string()),
            )
            .await;
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(RdpInputEvent::Close);
            let _ = state
                .runtime_tx
                .send(super::local_runtime::RdpLocalRuntimeCommand::Close);
        }
        self.run_probe(app, session_id, session, request).await
    }

    pub async fn close_session(&self, _app: &AppHandle, session_id: &str) -> Result<()> {
        if let Some((_, state)) = self.runtime.remove(session_id) {
            let _ = state.input_tx.send(RdpInputEvent::Close);
            let _ = state
                .runtime_tx
                .send(super::local_runtime::RdpLocalRuntimeCommand::Close);
        }
        if let Ok(session) = self.sessions.get(session_id) {
            session
                .update_state(DesktopConnectionState::Disconnected, None)
                .await;
            session.update_viewer_attached(false).await;
            let _ = self
                .push_viewer_status(session_id, Some("desktop.status.rdpSessionClosed".to_string()))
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
        let initial_route = decide_transport_route(&request);
        session
            .update_route_label(Some(initial_route.route_label.clone()))
            .await;
        session
            .update_route_kind(initial_route.route_kind.clone())
            .await;
        if let Err(runtime_error) = validate_desktop_transport_support(DesktopProtocol::Rdp, &request)
        {
            session.mark_runtime_error_v3(runtime_error.clone()).await;
            session
                .update_state(
                    DesktopConnectionState::Error,
                    Some(runtime_error.message_key.clone()),
                )
                .await;
            session.update_runtime_error(Some(runtime_error.clone())).await;
            let _ = self
                .push_viewer_status_with_args(
                    session_id,
                    Some(runtime_error.message_key),
                    Some(runtime_error.args),
                )
                .await;
            return Ok(());
        }
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some(initial_route.message_key),
                Some(initial_route.message_args),
            )
            .await;

        match select_rdp_target(&request).await {
            Ok(selected) => {
                if let Err(runtime_error) =
                    validate_rdp_runtime_compatibility(session_id, &selected.request, &selected.probe)
                {
                    session.mark_runtime_error_v3(runtime_error.clone()).await;
                    session
                        .update_state(
                            DesktopConnectionState::Error,
                            Some(runtime_error.message_key.clone()),
                        )
                        .await;
                    session.update_runtime_error(Some(runtime_error.clone())).await;
                    let _ = self
                        .push_viewer_status_with_args(
                            session_id,
                            Some(runtime_error.message_key),
                            Some(runtime_error.args),
                        )
                        .await;
                    return Ok(());
                }

                self.probes
                    .insert(session_id.to_string(), selected.probe.clone());
                session
                    .update_endpoint(selected.request.host.clone(), selected.request.port)
                    .await;
                session
                    .update_route_label(Some(selected.route_label.clone()))
                    .await;
                session.update_route_kind(selected.route_kind.clone()).await;
                session
                    .update_security(Some(build_rdp_security_metadata(
                        &selected.request,
                        &selected.probe,
                    )))
                    .await;
                session
                    .update_channel_states(build_rdp_channel_states(&selected.request))
                    .await;
                session
                    .update_network_quality(selected.probe.round_trip_ms, 0.0, 0.0)
                    .await;
                session.mark_connected().await;
                session
                    .update_state(DesktopConnectionState::Ready, None)
                    .await;
                let _ = self
                    .push_viewer_status_with_args(
                        session_id,
                        Some("desktop.status.rdpNegotiationReady".to_string()),
                        Some(runtime_error_args(&[(
                            "securityProtocol",
                            selected.probe.security_protocol.clone(),
                        )])),
                    )
                    .await;
                let lease = self
                    .supervisor
                    .activate(session_id, &session, DesktopWorkerRuntimeKind::InProcess)
                    .await;
                let (runtime_event_tx, runtime_event_rx) = mpsc::unbounded_channel();
                let runtime_tx = spawn_rdp_local_runtime(
                    tokio::runtime::Handle::current(),
                    lease.clone(),
                    session.clone(),
                    selected.request.clone(),
                    self.viewers.clone(),
                    self.supervisor.clone(),
                    runtime_event_tx,
                )?;
                let (input_tx, input_rx) = mpsc::unbounded_channel();
                self.runtime.insert(
                    session_id.to_string(),
                    RdpSessionState {
                        run_id: lease.worker_id.clone(),
                        input_tx,
                        runtime_tx,
                    },
                );
                let _ = self
                    .push_viewer_runtime_state_with_args(
                        session_id,
                        Some("desktop.status.rdpRuntimeActivated".to_string()),
                        Some(runtime_error_args(&[(
                            "generation",
                            lease.generation.to_string(),
                        )])),
                    )
                    .await;
                let runtime = self.runtime.clone();
                let probes = self.probes.clone();
                let viewers = self.viewers.clone();
                let supervisor = self.supervisor.clone();
                let app = app.clone();
                let session_for_task = session.clone();
                let request_for_task = selected.request.clone();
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
                        runtime_event_rx,
                    )
                    .await;
                });
            }
            Err(error) => {
                let message = error.to_string();
                let runtime_error = classify_rdp_runtime_error(session_id, &message);
                session.mark_runtime_error_v3(runtime_error.clone()).await;
                session
                    .update_state(
                        DesktopConnectionState::Error,
                        Some(runtime_error.message_key.clone()),
                    )
                    .await;
                session.update_runtime_error(Some(runtime_error.clone())).await;
                let _ = self
                    .push_viewer_status_with_args(
                        session_id,
                        Some(runtime_error.message_key),
                        Some(runtime_error.args),
                    )
                    .await;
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

async fn select_rdp_target(request: &DesktopConnectionRequest) -> Result<SelectedRdpTarget> {
    let timeout = std::time::Duration::from_millis(u64::from(request.connect_timeout_ms.max(1000)));
    let mut last_error = None;

    for candidate in rdp_target_candidates(request) {
        match probe_rdp(
            &candidate.host,
            candidate.port,
            request.proxy.as_ref(),
            timeout,
        )
        .await
        {
            Ok(probe) => {
                let selected_request = request_for_target(request, &candidate);
                let (route_kind, route_label) = route_for_target(request, &candidate);
                return Ok(SelectedRdpTarget {
                    request: selected_request,
                    probe,
                    route_kind,
                    route_label,
                });
            }
            Err(error) => {
                last_error = Some(error);
            }
        }
    }

    Err(last_error.unwrap_or_else(|| AppError::Other("No RDP targets available".to_string())))
}

fn rdp_target_candidates(request: &DesktopConnectionRequest) -> Vec<RdpTargetCandidate> {
    std::iter::once(RdpTargetCandidate {
        host: request.host.clone(),
        port: request.port,
        primary_target: true,
    })
    .chain(
        request
            .backup_targets
            .iter()
            .map(|target| RdpTargetCandidate {
                host: target.host.clone(),
                port: target.port,
                primary_target: false,
            }),
    )
    .collect()
}

fn request_for_target(
    request: &DesktopConnectionRequest,
    candidate: &RdpTargetCandidate,
) -> DesktopConnectionRequest {
    let mut selected_request = request.clone();
    selected_request.host = candidate.host.clone();
    selected_request.port = candidate.port;
    if !candidate.primary_target || selected_request.tls_server_name.is_none() {
        selected_request.tls_server_name = Some(candidate.host.clone());
    }
    selected_request
}

fn route_for_target(
    request: &DesktopConnectionRequest,
    candidate: &RdpTargetCandidate,
) -> (String, String) {
    let decision = decide_transport_route_for_target(
        request,
        &candidate.host,
        candidate.port,
        candidate.primary_target,
    );
    (decision.route_kind, decision.route_label)
}

fn classify_rdp_runtime_error(session_id: &str, message: &str) -> RuntimeErrorV3 {
    let lower = message.to_ascii_lowercase();
    if lower.contains("authentication")
        || lower.contains("credssp")
        || lower.contains("logon")
        || lower.contains("password")
    {
        return RuntimeErrorV3::new(
            "RDP_AUTH_FAILED",
            "desktop.error.rdpAuthFailed",
            crate::protocols::shared::desktop::runtime_error_args(&[
                ("sessionId", session_id.to_string()),
                ("detail", message.to_string()),
            ]),
            true,
            crate::protocols::shared::desktop::DesktopFailureKind::Auth,
            crate::protocols::shared::desktop::DesktopRecoveryAction::PromptPassword,
        );
    }

    if lower.contains("standard rdp security")
        || lower.contains("does not support it")
        || lower.contains("unsupported")
    {
        return RuntimeErrorV3::new(
            "RDP_PROTOCOL_UNSUPPORTED",
            "desktop.error.rdpProtocolUnsupported",
            crate::protocols::shared::desktop::runtime_error_args(&[
                ("sessionId", session_id.to_string()),
                ("detail", message.to_string()),
            ]),
            false,
            crate::protocols::shared::desktop::DesktopFailureKind::Protocol,
            crate::protocols::shared::desktop::DesktopRecoveryAction::None,
        );
    }

    RuntimeErrorV3::new(
        "RDP_CONNECT_FAILED",
        "desktop.error.rdpConnectFailed",
        crate::protocols::shared::desktop::runtime_error_args(&[
            ("sessionId", session_id.to_string()),
            ("detail", message.to_string()),
        ]),
        true,
        crate::protocols::shared::desktop::DesktopFailureKind::Transport,
        crate::protocols::shared::desktop::DesktopRecoveryAction::ManualRetry,
    )
}

fn build_rdp_security_metadata(
    request: &DesktopConnectionRequest,
    probe: &super::probe::RdpProbeResult,
) -> DesktopSecurityMetadata {
    let tls_mode = match request.tls_validation.trim() {
        "systemOrTrustStore" => "systemOrTrustStore",
        "insecureNoValidation" => "insecureNoValidation",
        _ if request.strict_remote_identity => "systemOrTrustStore",
        _ => "insecureNoValidation",
    };
    let tls_validation = if !probe.supports_tls {
        "tls-unavailable"
    } else if request.strict_remote_identity {
        "native-root-store"
    } else {
        "insecure-no-remote-identity"
    };

    DesktopSecurityMetadata {
        transport: "tcp".to_string(),
        security_label: probe.security_protocol.clone(),
        tls_mode: Some(tls_mode.to_string()),
        tls_active: probe.supports_tls,
        tls_server_name: request.tls_server_name.clone(),
        tls_protocol_version: None,
        tls_cipher_suite: None,
        tls_validation: Some(tls_validation.to_string()),
        peer_certificate_count: 0,
        peer_certificate_fingerprint_sha256: None,
    }
}

fn build_rdp_channel_states(request: &DesktopConnectionRequest) -> Vec<DesktopChannelState> {
    let audio_enabled = request.rdp_audio_mode != "mute";
    vec![
        DesktopChannelState {
            name: "cliprdr".to_string(),
            enabled: request.clipboard,
            ready: request.clipboard,
        },
        DesktopChannelState {
            name: "displaycontrol".to_string(),
            enabled: true,
            ready: true,
        },
        DesktopChannelState {
            name: "rdpdr".to_string(),
            enabled: request.local_drive_mapping,
            ready: request.local_drive_mapping,
        },
        DesktopChannelState {
            name: "rdpsnd".to_string(),
            enabled: audio_enabled,
            ready: audio_enabled,
        },
    ]
}

fn build_capabilities(
    clipboard: bool,
    local_drive_mapping: bool,
    smart_acceleration: bool,
    dynamic_resize: bool,
) -> DesktopCapabilities {
    DesktopCapabilities {
        clipboard,
        remote_resize: dynamic_resize,
        remote_resize_mode: if dynamic_resize {
            DesktopRemoteResizeMode::Protocol
        } else {
            DesktopRemoteResizeMode::Disabled
        },
        viewer_scale: true,
        pointer_input: true,
        keyboard_input: true,
        local_drive_mapping,
        smart_acceleration,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        build_rdp_channel_states, build_rdp_security_metadata, rdp_target_candidates,
        request_for_target, route_for_target, RdpTargetCandidate,
    };
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopEndpointTarget,
        DesktopPerformanceProfile,
    };
    use crate::services::rdp::probe::RdpProbeResult;
    use crate::services::rdp::runtime_compatibility::validate_rdp_runtime_compatibility;

    fn sample_request(strict_remote_identity: bool) -> DesktopConnectionRequest {
        DesktopConnectionRequest {
            host: "rdp.example.test".to_string(),
            port: 3389,
            username: Some("demo".to_string()),
            password: Some("secret".to_string()),
            proxy: None,
            strict_remote_identity,
            tls_server_name: Some("rdp.example.test".to_string()),
            tls_validation: if strict_remote_identity {
                "systemOrTrustStore".to_string()
            } else {
                "insecureNoValidation".to_string()
            },
            width: 1280,
            height: 720,
            fullscreen: false,
            target_fps: 30,
            dynamic_resize: true,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: DesktopPerformanceProfile::WanBalanced,
            clipboard: true,
            local_drive_mapping: true,
            printer_redirect: false,
            smart_acceleration: true,
            rdp_domain: Some("LAB".to_string()),
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            auto_reconnect: true,
            retry_max_attempts: 3,
            retry_backoff_base_ms: 500,
            retry_backoff_max_ms: 5000,
            retry_jitter_ratio: 0.15,
            connect_timeout_ms: 8000,
            health_check_ms: 5000,
            backup_targets: vec![
                DesktopEndpointTarget {
                    host: "rdp-backup-1.example.test".to_string(),
                    port: 3390,
                },
                DesktopEndpointTarget {
                    host: "rdp-backup-2.example.test".to_string(),
                    port: 3391,
                },
            ],
            transport_priority: vec!["tcp".to_string()],
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: vec![],
            turn_servers: vec![],
            relay_endpoint: None,
            relay_token: None,
        }
    }

    #[test]
    fn strict_rdp_probe_security_reports_native_root_store_validation() {
        let metadata = build_rdp_security_metadata(
            &sample_request(true),
            &RdpProbeResult {
                security_protocol: "CredSSP / NLA".to_string(),
                supports_tls: true,
                supports_nla: true,
                round_trip_ms: 12.0,
            },
        );

        assert_eq!(metadata.tls_mode.as_deref(), Some("systemOrTrustStore"));
        assert_eq!(metadata.tls_validation.as_deref(), Some("native-root-store"));
        assert_eq!(
            metadata.tls_server_name.as_deref(),
            Some("rdp.example.test")
        );
    }

    #[test]
    fn non_strict_rdp_probe_security_reports_insecure_identity_mode() {
        let metadata = build_rdp_security_metadata(
            &sample_request(false),
            &RdpProbeResult {
                security_protocol: "TLS".to_string(),
                supports_tls: true,
                supports_nla: false,
                round_trip_ms: 10.0,
            },
        );

        assert_eq!(metadata.tls_mode.as_deref(), Some("insecureNoValidation"));
        assert_eq!(
            metadata.tls_validation.as_deref(),
            Some("insecure-no-remote-identity")
        );
    }

    #[test]
    fn rdp_channel_state_matrix_follows_requested_capabilities() {
        let channels = build_rdp_channel_states(&sample_request(false));

        assert!(channels
            .iter()
            .any(|channel| channel.name == "cliprdr" && channel.ready));
        assert!(channels
            .iter()
            .any(|channel| channel.name == "rdpdr" && channel.ready));
        assert!(channels
            .iter()
            .any(|channel| channel.name == "displaycontrol" && channel.ready));
        assert!(channels
            .iter()
            .any(|channel| channel.name == "rdpsnd" && channel.ready));
    }

    #[test]
    fn rdp_channel_state_disables_audio_when_muted() {
        let mut request = sample_request(false);
        request.rdp_audio_mode = "mute".to_string();

        let channels = build_rdp_channel_states(&request);

        assert!(channels
            .iter()
            .any(|channel| channel.name == "rdpsnd" && !channel.ready));
    }

    #[test]
    fn backup_target_candidates_keep_primary_first() {
        let candidates = rdp_target_candidates(&sample_request(true));

        assert_eq!(candidates.len(), 3);
        assert_eq!(
            candidates[0],
            RdpTargetCandidate {
                host: "rdp.example.test".to_string(),
                port: 3389,
                primary_target: true,
            }
        );
        assert_eq!(candidates[1].host, "rdp-backup-1.example.test");
        assert!(!candidates[1].primary_target);
    }

    #[test]
    fn backup_target_request_rewrites_tls_server_name_to_selected_host() {
        let request = sample_request(true);
        let candidate = RdpTargetCandidate {
            host: "rdp-backup-1.example.test".to_string(),
            port: 3390,
            primary_target: false,
        };

        let selected = request_for_target(&request, &candidate);

        assert_eq!(selected.host, "rdp-backup-1.example.test");
        assert_eq!(selected.port, 3390);
        assert_eq!(
            selected.tls_server_name.as_deref(),
            Some("rdp-backup-1.example.test")
        );
    }

    #[test]
    fn backup_target_route_label_mentions_proxy_when_present() {
        let mut request = sample_request(false);
        request.proxy = Some(crate::protocols::shared::desktop::DesktopProxyOptions {
            proxy_type: crate::protocols::shared::desktop::DesktopProxyType::Http,
            host: "proxy.example.test".to_string(),
            port: 8080,
            username: None,
            password: None,
        });
        let candidate = RdpTargetCandidate {
            host: "rdp-backup-1.example.test".to_string(),
            port: 3390,
            primary_target: false,
        };

        let (kind, label) = route_for_target(&request, &candidate);

        assert_eq!(kind, "backup-target");
        assert!(label.contains("rdp-backup-1.example.test:3390"));
        assert!(label.contains("proxy"));
    }

    #[test]
    fn standard_rdp_security_is_rejected_before_runtime_start() {
        let error = validate_rdp_runtime_compatibility(
            "session-1",
            &sample_request(true),
            &RdpProbeResult {
                security_protocol: "RDP Security".to_string(),
                supports_tls: false,
                supports_nla: false,
                round_trip_ms: 8.0,
            },
        )
        .unwrap_err();

        assert_eq!(error.code, "RDP_STANDARD_SECURITY_UNSUPPORTED");
        assert_eq!(
            error.message_key,
            "desktop.error.rdpStandardSecurityUnsupported"
        );
        assert_eq!(error.args.get("host").map(String::as_str), Some("rdp.example.test"));
        assert_eq!(error.args.get("port").map(String::as_str), Some("3389"));
    }

    #[test]
    fn enhanced_rdp_security_remains_allowed() {
        let result = validate_rdp_runtime_compatibility(
            "session-1",
            &sample_request(true),
            &RdpProbeResult {
                security_protocol: "CredSSP / NLA".to_string(),
                supports_tls: true,
                supports_nla: true,
                round_trip_ms: 8.0,
            },
        );

        assert!(result.is_ok());
    }
}
