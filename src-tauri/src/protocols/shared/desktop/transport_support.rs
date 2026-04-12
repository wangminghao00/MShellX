use super::{
    runtime_error_args, DesktopConnectionRequest, DesktopFailureKind, DesktopProtocol,
    DesktopRecoveryAction, RuntimeErrorV3,
};

#[derive(Debug, Clone, PartialEq, Eq)]
struct UnsupportedDesktopTransport {
    route_kind: &'static str,
    route_label: String,
}

pub fn validate_desktop_transport_support(
    protocol: DesktopProtocol,
    request: &DesktopConnectionRequest,
) -> std::result::Result<(), RuntimeErrorV3> {
    let Some(route) = requested_unsupported_transport(request) else {
        return Ok(());
    };

    Err(RuntimeErrorV3::new(
        format!("{}_TRANSPORT_ROUTE_UNSUPPORTED", protocol_code(protocol)),
        "desktop.error.transportRouteUnsupported",
        runtime_error_args(&[
            ("protocol", protocol_label(protocol).to_string()),
            ("routeKind", route.route_kind.to_string()),
            ("routeLabel", route.route_label),
        ]),
        false,
        DesktopFailureKind::Protocol,
        DesktopRecoveryAction::None,
    ))
}

fn requested_unsupported_transport(
    request: &DesktopConnectionRequest,
) -> Option<UnsupportedDesktopTransport> {
    match request.nat_mode.as_str() {
        "relay" => Some(UnsupportedDesktopTransport {
            route_kind: "relay",
            route_label: request
                .relay_endpoint
                .as_ref()
                .map(|endpoint| format!("relay {endpoint}"))
                .unwrap_or_else(|| "relay".to_string()),
        }),
        "stun-turn" => Some(UnsupportedDesktopTransport {
            route_kind: "stun-turn",
            route_label: "stun-turn".to_string(),
        }),
        _ if request.quic_enabled => Some(UnsupportedDesktopTransport {
            route_kind: "quic",
            route_label: "quic-preferred".to_string(),
        }),
        _ => None,
    }
}

fn protocol_code(protocol: DesktopProtocol) -> &'static str {
    match protocol {
        DesktopProtocol::Rdp => "RDP",
        DesktopProtocol::Vnc => "VNC",
    }
}

fn protocol_label(protocol: DesktopProtocol) -> &'static str {
    match protocol {
        DesktopProtocol::Rdp => "RDP",
        DesktopProtocol::Vnc => "VNC",
    }
}

#[cfg(test)]
mod tests {
    use super::validate_desktop_transport_support;
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopPerformanceProfile,
        DesktopProtocol,
    };

    fn sample_request() -> DesktopConnectionRequest {
        DesktopConnectionRequest {
            host: "desktop.example.test".to_string(),
            port: 5900,
            username: Some("demo".to_string()),
            password: Some("secret".to_string()),
            proxy: None,
            strict_remote_identity: false,
            tls_server_name: None,
            tls_validation: "insecureNoValidation".to_string(),
            width: 1280,
            height: 720,
            fullscreen: false,
            target_fps: 30,
            dynamic_resize: true,
            bandwidth_mode: DesktopBandwidthMode::Unlimited,
            bandwidth_limit_kib: 0,
            profile: DesktopPerformanceProfile::WanBalanced,
            clipboard: true,
            local_drive_mapping: false,
            printer_redirect: false,
            smart_acceleration: false,
            rdp_domain: None,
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
            backup_targets: vec![],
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
    fn tcp_route_remains_supported() {
        assert!(validate_desktop_transport_support(DesktopProtocol::Vnc, &sample_request()).is_ok());
    }

    #[test]
    fn relay_route_is_rejected_for_current_runtime() {
        let mut request = sample_request();
        request.nat_mode = "relay".to_string();
        request.relay_endpoint = Some("relay://relay-a.example.test:19090".to_string());

        let error = validate_desktop_transport_support(DesktopProtocol::Rdp, &request)
            .unwrap_err();

        assert_eq!(error.code, "RDP_TRANSPORT_ROUTE_UNSUPPORTED");
        assert_eq!(error.message_key, "desktop.error.transportRouteUnsupported");
        assert_eq!(error.args.get("routeKind").map(String::as_str), Some("relay"));
    }

    #[test]
    fn quic_route_is_rejected_for_current_runtime() {
        let mut request = sample_request();
        request.quic_enabled = true;

        let error = validate_desktop_transport_support(DesktopProtocol::Vnc, &request)
            .unwrap_err();

        assert_eq!(error.code, "VNC_TRANSPORT_ROUTE_UNSUPPORTED");
        assert_eq!(error.args.get("routeKind").map(String::as_str), Some("quic"));
    }
}
