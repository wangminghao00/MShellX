use std::sync::Arc;

use dashmap::DashMap;

use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopFailureKind,
    DesktopProtocol, DesktopRecoveryAction, DesktopSecurityMetadata, DesktopSessionHandle,
    DesktopSupervisor, DesktopSupervisorLease, DesktopViewerControlEventV2,
};
use crate::services::vnc::VncTrustObservation;

use super::super::config::VncSessionRequest;
use super::super::VncSessionState;

pub(crate) fn security_from_observation(
    request: &VncSessionRequest,
    security_label: &str,
    observation: &VncTrustObservation,
) -> DesktopSecurityMetadata {
    let rsa_aes = observation.validation.starts_with("rsa-aes");
    DesktopSecurityMetadata {
        transport: if rsa_aes {
            "rsa-aes-handshake".to_string()
        } else {
            "tls-handshake".to_string()
        },
        security_label: security_label.to_string(),
        tls_mode: Some(request.encryption_policy.label().to_string()),
        tls_active: false,
        tls_server_name: observation.server_name.clone(),
        tls_protocol_version: None,
        tls_cipher_suite: None,
        tls_validation: Some(observation.validation.clone()),
        peer_certificate_count: observation.peer_certificate_count,
        peer_certificate_fingerprint_sha256: Some(observation.fingerprint_sha256.clone()),
    }
}

pub(crate) fn stall_check_period(stall_timeout: std::time::Duration) -> std::time::Duration {
    stall_timeout
        .min(std::time::Duration::from_secs(5))
        .max(std::time::Duration::from_secs(1))
}

pub(crate) fn is_session_stalled(
    last_server_activity: tokio::time::Instant,
    now: tokio::time::Instant,
    stall_timeout: std::time::Duration,
) -> bool {
    now.duration_since(last_server_activity) >= stall_timeout
}

pub(crate) fn stalled_session_message(stall_timeout: std::time::Duration) -> String {
    format!(
        "VNC server became unresponsive after {}s without inbound activity",
        stall_timeout.as_secs()
    )
}

pub(super) async fn handle_runtime_error(
    publisher: &DesktopEventPublisher,
    viewers: &DesktopRealtimeSessionHub,
    supervisor: &DesktopSupervisor,
    lease: &DesktopSupervisorLease,
    session: &DesktopSessionHandle,
    session_id: &str,
    runtime: &Arc<DashMap<String, VncSessionState>>,
    run_id: &str,
    message: String,
) {
    if !is_active_runtime(runtime, session_id, run_id) {
        return;
    }
    let _ = supervisor.mark_error(lease, Some(message.clone()));
    let (failure_kind, action_required) = classify_runtime_failure(&message);
    session
        .mark_runtime_failure(
            Some(failure_kind),
            Some(action_required),
            Some(message.clone()),
        )
        .await;
    session
        .update_state(DesktopConnectionState::Error, Some(message.clone()))
        .await;
    if viewers.is_attached(session_id) {
        let _ = viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state(
                session.snapshot().await,
                Some(message.clone()),
            ),
        );
    }
    publisher.emit(
        session_id,
        DesktopProtocol::Vnc,
        "error",
        Some(DesktopConnectionState::Error),
        DesktopEventData {
            message: Some(message),
            ..DesktopEventData::default()
        },
    );
}

fn classify_runtime_failure(message: &str) -> (DesktopFailureKind, DesktopRecoveryAction) {
    let lower = message.to_ascii_lowercase();
    if [
        "unsupported vnc",
        "illegal vnc",
        "invalid vnc",
        "decode vnc",
        "unsupported desktop window protocol",
    ]
    .iter()
    .any(|pattern| lower.contains(pattern))
    {
        return (DesktopFailureKind::Protocol, DesktopRecoveryAction::None);
    }

    (DesktopFailureKind::Transport, DesktopRecoveryAction::ManualRetry)
}

pub(super) fn is_active_runtime(
    runtime: &Arc<DashMap<String, VncSessionState>>,
    session_id: &str,
    run_id: &str,
) -> bool {
    runtime
        .get(session_id)
        .map(|entry| entry.run_id == run_id)
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::security_from_observation;
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopPerformanceProfile, VncAuthMode,
        VncColorLevel, VncCursorMode, VncEncryptionPolicy, VncPreferredEncoding,
    };
    use crate::services::vnc::config::VncRuntimePolicy;
    use crate::services::vnc::{VncSessionRequest, VncTrustObservation};

    fn sample_request() -> VncSessionRequest {
        VncSessionRequest {
            connection: DesktopConnectionRequest {
                host: "10.0.0.9".to_string(),
                port: 5901,
                username: Some("demo".to_string()),
                password: Some("secret".to_string()),
                proxy: None,
                strict_remote_identity: false,
                tls_server_name: None,
                tls_validation: "systemOrTrustStore".to_string(),
                width: 1280,
                height: 720,
                fullscreen: false,
                target_fps: 30,
                dynamic_resize: false,
                bandwidth_mode: DesktopBandwidthMode::Auto,
                bandwidth_limit_kib: 0,
                profile: DesktopPerformanceProfile::WanBalanced,
                clipboard: true,
                local_drive_mapping: false,
                printer_redirect: false,
                smart_acceleration: false,
                auto_reconnect: true,
                connect_timeout_ms: 8000,
                health_check_ms: 5000,
                backup_targets: vec![],
                transport_priority: vec!["tcp".to_string()],
                quic_enabled: false,
                nat_mode: "off".to_string(),
                stun_servers: Vec::new(),
                turn_servers: Vec::new(),
                relay_endpoint: None,
                relay_token: None,
            },
            auth_certificate_path: None,
            view_only: false,
            shared_session: true,
            accept_bell: true,
            allow_client_clipboard: true,
            allow_server_clipboard: true,
            send_initial_clipboard: false,
            server_clipboard_grace_time_ms: 1000,
            auto_reconnect: true,
            dynamic_resolution: false,
            preferred_encoding: VncPreferredEncoding::Auto,
            color_level: VncColorLevel::Full,
            compression_level: 6,
            quality_level: 6,
            cursor_mode: VncCursorMode::Remote,
            auth_mode: VncAuthMode::Auto,
            encryption_policy: VncEncryptionPolicy::ServerChoice,
            tls_server_name: None,
            proxy: None,
            policy: VncRuntimePolicy::default(),
            effective_params: std::collections::BTreeMap::new(),
            resolved_params: std::collections::BTreeMap::new(),
        }
    }

    #[test]
    fn security_from_observation_marks_rsa_aes_transport() {
        let metadata = security_from_observation(
            &sample_request(),
            "VNC security handshake failed",
            &VncTrustObservation {
                host: "10.0.0.9".to_string(),
                port: 5901,
                server_name: None,
                fingerprint_sha256: "AA:BB".to_string(),
                peer_certificate_count: 1,
                validation: "rsa-aes-server-key-unapproved".to_string(),
                message: Some("approve required".to_string()),
                observed_at: 1,
            },
        );

        assert_eq!(metadata.transport, "rsa-aes-handshake");
        assert_eq!(
            metadata.peer_certificate_fingerprint_sha256.as_deref(),
            Some("AA:BB")
        );
    }
}
