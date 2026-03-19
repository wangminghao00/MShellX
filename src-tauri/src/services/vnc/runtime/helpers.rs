use std::sync::Arc;

use dashmap::DashMap;

use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
    DesktopSecurityMetadata, DesktopSessionHandle, DesktopSupervisor, DesktopSupervisorLease,
    DesktopViewerControlEventV2, DesktopViewerRegistry,
};
use crate::services::vnc::VncTrustObservation;

use super::super::config::VncSessionRequest;
use super::super::VncSessionState;

pub(crate) fn security_from_observation(
    request: &VncSessionRequest,
    security_label: &str,
    observation: &VncTrustObservation,
) -> DesktopSecurityMetadata {
    DesktopSecurityMetadata {
        transport: "tls-handshake".to_string(),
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
    viewers: &DesktopViewerRegistry,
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
    session.mark_runtime_error(Some(message.clone())).await;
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
