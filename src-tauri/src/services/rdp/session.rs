use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::errors::{AppError, Result};
use crate::host::supports_rdp_cred_ssp;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopChannelState, DesktopConnectionRequest,
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
    DesktopRendererInfo, DesktopSecurityMetadata, DesktopSession, DesktopSessionHandle,
    DesktopSessionMetadata, DesktopSessionMetrics, DesktopSessionSnapshot, DesktopTransportStats,
    DesktopWorkerRuntimeKind, DesktopWorkerState, RdpConnectOptions,
};
use crate::utils;

use super::local_runtime::spawn_rdp_local_runtime;
use super::probe::probe_rdp;
use super::runtime::{run_rdp_loop, RdpInputEvent, RdpSessionState};
use super::transport::{connect_status_message, route_kind, route_label};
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
            auto_reconnect: options.auto_reconnect,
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
            last_failure_kind: None,
            action_required: None,
            clipboard_text: None,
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
            let _ = state
                .runtime_tx
                .send(super::local_runtime::RdpLocalRuntimeCommand::Close);
        }
        self.run_probe(app, session_id, session, request).await
    }

    pub async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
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
            request.dynamic_resize,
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

        match select_rdp_target(&request).await.and_then(|selected| {
            validate_rdp_runtime_compatibility(&selected.request, &selected.probe)?;
            Ok(selected)
        }) {
            Ok(selected) => {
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
                    .push_viewer_status(
                        session_id,
                        Some(format!(
                            "RDP negotiation ready ({})",
                            selected.probe.security_protocol
                        )),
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
                    .push_viewer_runtime_state(
                        session_id,
                        Some(format!("RDP runtime {} activated", lease.generation)),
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
                publisher.emit(
                    session_id,
                    DesktopProtocol::Rdp,
                    "status",
                    Some(DesktopConnectionState::Ready),
                    DesktopEventData {
                        message: Some(format!(
                            "RDP negotiation ready ({})",
                            selected.probe.security_protocol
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
    if candidate.primary_target {
        return (route_kind(request).to_string(), route_label(request));
    }

    if request.proxy.is_some() {
        (
            "backup-target".to_string(),
            format!(
                "backup {}:{} via {}",
                candidate.host,
                candidate.port,
                route_label(request)
            ),
        )
    } else {
        (
            "backup-target".to_string(),
            format!("backup {}:{}", candidate.host, candidate.port),
        )
    }
}

fn build_rdp_security_metadata(
    request: &DesktopConnectionRequest,
    probe: &super::probe::RdpProbeResult,
) -> DesktopSecurityMetadata {
    DesktopSecurityMetadata {
        transport: "tcp".to_string(),
        security_label: probe.security_protocol.clone(),
        tls_mode: Some(if request.strict_remote_identity {
            "systemOrTrustStore".to_string()
        } else if probe.supports_tls {
            "autoSecure".to_string()
        } else {
            "legacyDisabled".to_string()
        }),
        tls_active: probe.supports_tls,
        tls_server_name: request.tls_server_name.clone(),
        tls_protocol_version: None,
        tls_cipher_suite: None,
        tls_validation: Some(if request.strict_remote_identity {
            "probe-pending-native-validation".to_string()
        } else {
            "probeOnly".to_string()
        }),
        peer_certificate_count: 0,
        peer_certificate_fingerprint_sha256: None,
    }
}

fn validate_rdp_runtime_compatibility(
    request: &DesktopConnectionRequest,
    probe: &super::probe::RdpProbeResult,
) -> Result<()> {
    if !probe.supports_tls && !probe.supports_nla {
        return Err(AppError::Other(format!(
            "Server {}:{} only supports Standard RDP Security, which this client does not support. Enable TLS or CredSSP / NLA on the server and try again.",
            request.host, request.port
        )));
    }

    if probe.supports_nla && !supports_rdp_cred_ssp() && !probe.supports_tls {
        return Err(AppError::Other(format!(
            "Server {}:{} requires CredSSP / NLA, but this host runtime does not support it. Connect from Windows or enable TLS security on the server.",
            request.host, request.port
        )));
    }

    Ok(())
}

fn build_rdp_channel_states(request: &DesktopConnectionRequest) -> Vec<DesktopChannelState> {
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
            enabled: false,
            ready: false,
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
        request_for_target, route_for_target, validate_rdp_runtime_compatibility,
        RdpTargetCandidate,
    };
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopEndpointTarget,
        DesktopPerformanceProfile,
    };
    use crate::services::rdp::probe::RdpProbeResult;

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
            auto_reconnect: true,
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
    fn strict_rdp_probe_security_marks_native_validation_pending() {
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
        assert_eq!(
            metadata.tls_validation.as_deref(),
            Some("probe-pending-native-validation")
        );
        assert_eq!(
            metadata.tls_server_name.as_deref(),
            Some("rdp.example.test")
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
            &sample_request(true),
            &RdpProbeResult {
                security_protocol: "RDP Security".to_string(),
                supports_tls: false,
                supports_nla: false,
                round_trip_ms: 8.0,
            },
        )
        .unwrap_err()
        .to_string();

        assert!(error.contains("Standard RDP Security"));
        assert!(error.contains("Enable TLS or CredSSP / NLA"));
    }

    #[test]
    fn enhanced_rdp_security_remains_allowed() {
        let result = validate_rdp_runtime_compatibility(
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
