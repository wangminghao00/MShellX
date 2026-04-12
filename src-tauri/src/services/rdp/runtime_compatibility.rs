use crate::host::supports_rdp_cred_ssp;
use crate::protocols::shared::desktop::{
    runtime_error_args, DesktopConnectionRequest, DesktopFailureKind, DesktopRecoveryAction,
    RuntimeErrorV3,
};

use super::probe::RdpProbeResult;

pub(super) fn validate_rdp_runtime_compatibility(
    session_id: &str,
    request: &DesktopConnectionRequest,
    probe: &RdpProbeResult,
) -> std::result::Result<(), RuntimeErrorV3> {
    if request.rdp_admin_mode {
        return Err(RuntimeErrorV3::new(
            "RDP_ADMIN_MODE_UNSUPPORTED",
            "desktop.error.rdpAdminModeUnsupported",
            runtime_error_args(&[("sessionId", session_id.to_string())]),
            false,
            DesktopFailureKind::Protocol,
            DesktopRecoveryAction::None,
        ));
    }

    if !probe.supports_tls && !probe.supports_nla {
        return Err(RuntimeErrorV3::new(
            "RDP_STANDARD_SECURITY_UNSUPPORTED",
            "desktop.error.rdpStandardSecurityUnsupported",
            runtime_error_args(&[
                ("sessionId", session_id.to_string()),
                ("host", request.host.clone()),
                ("port", request.port.to_string()),
            ]),
            false,
            DesktopFailureKind::Protocol,
            DesktopRecoveryAction::None,
        ));
    }

    if probe.supports_nla && !supports_rdp_cred_ssp() && !probe.supports_tls {
        return Err(RuntimeErrorV3::new(
            "RDP_CREDSSP_RUNTIME_UNSUPPORTED",
            "desktop.error.rdpCredSspRuntimeUnsupported",
            runtime_error_args(&[
                ("sessionId", session_id.to_string()),
                ("host", request.host.clone()),
                ("port", request.port.to_string()),
            ]),
            false,
            DesktopFailureKind::Protocol,
            DesktopRecoveryAction::None,
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::validate_rdp_runtime_compatibility;
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopEndpointTarget,
        DesktopFailureKind, DesktopPerformanceProfile,
    };
    use crate::services::rdp::probe::RdpProbeResult;

    fn sample_request() -> DesktopConnectionRequest {
        DesktopConnectionRequest {
            host: "rdp.example.test".to_string(),
            port: 3389,
            username: Some("demo".to_string()),
            password: Some("secret".to_string()),
            proxy: None,
            strict_remote_identity: true,
            tls_server_name: Some("rdp.example.test".to_string()),
            tls_validation: "systemOrTrustStore".to_string(),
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
            backup_targets: vec![DesktopEndpointTarget {
                host: "rdp-backup.example.test".to_string(),
                port: 3390,
            }],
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
    fn admin_mode_is_rejected_before_runtime_start() {
        let mut request = sample_request();
        request.rdp_admin_mode = true;

        let error = validate_rdp_runtime_compatibility(
            "session-1",
            &request,
            &RdpProbeResult {
                security_protocol: "CredSSP / NLA".to_string(),
                supports_tls: true,
                supports_nla: true,
                round_trip_ms: 10.0,
            },
        )
        .unwrap_err();

        assert_eq!(error.code, "RDP_ADMIN_MODE_UNSUPPORTED");
        assert_eq!(
            error.message_key,
            "desktop.error.rdpAdminModeUnsupported"
        );
        assert_eq!(error.failure_kind, DesktopFailureKind::Protocol);
    }

    #[test]
    fn tls_less_credssp_requirement_is_rejected_with_structured_key() {
        if crate::host::supports_rdp_cred_ssp() {
            return;
        }

        let error = validate_rdp_runtime_compatibility(
            "session-1",
            &sample_request(),
            &RdpProbeResult {
                security_protocol: "CredSSP / NLA".to_string(),
                supports_tls: false,
                supports_nla: true,
                round_trip_ms: 10.0,
            },
        )
        .unwrap_err();

        assert_eq!(error.code, "RDP_CREDSSP_RUNTIME_UNSUPPORTED");
        assert_eq!(
            error.message_key,
            "desktop.error.rdpCredSspRuntimeUnsupported"
        );
    }
}
