use crate::errors::{AppError, Result};
use crate::types::{
    ConnectionCapability, ConnectionConfigDraftDto, ConnectionProtocol,
    ProtocolCapabilityRegistryItemDto, ProtocolCapabilityStateDto,
};

const ALL_CAPABILITIES: [ConnectionCapability; 9] = [
    ConnectionCapability::Terminal,
    ConnectionCapability::Desktop,
    ConnectionCapability::RemoteExec,
    ConnectionCapability::RemoteFs,
    ConnectionCapability::PortForward,
    ConnectionCapability::StrictRemoteIdentity,
    ConnectionCapability::Proxy,
    ConnectionCapability::Retry,
    ConnectionCapability::Keepalive,
];

const DEFAULT_RETRY_MAX_ATTEMPTS: i64 = 3;
const DEFAULT_RETRY_BACKOFF_BASE_MS: i64 = 500;
const DEFAULT_RETRY_BACKOFF_MAX_MS: i64 = 5000;
const DEFAULT_RETRY_JITTER_RATIO: f64 = 0.15;
const DEFAULT_ROUTE_PROBE_TIMEOUT_MS: i64 = 2000;
const DEFAULT_ROUTE_HEALTH_WINDOW_MS: i64 = 15000;
const DISABLED_KEEPALIVE_SECONDS: i64 = 0;

pub fn build_capability_registry() -> Vec<ProtocolCapabilityRegistryItemDto> {
    [
        ConnectionProtocol::Ssh,
        ConnectionProtocol::Mosh,
        ConnectionProtocol::Telnet,
        ConnectionProtocol::Rlogin,
        ConnectionProtocol::Serial,
        ConnectionProtocol::Rdp,
        ConnectionProtocol::Vnc,
    ]
    .into_iter()
    .map(|protocol| ProtocolCapabilityRegistryItemDto {
        protocol,
        capabilities: ALL_CAPABILITIES
            .iter()
            .copied()
            .map(|capability| {
                let enabled = capability_enabled(protocol, capability);
                ProtocolCapabilityStateDto {
                    capability,
                    declared: enabled,
                    configurable: enabled,
                    executable: enabled,
                    observable: enabled,
                }
            })
            .collect(),
    })
    .collect()
}

pub fn validate_draft_against_capabilities(draft: &ConnectionConfigDraftDto) -> Result<()> {
    let protocol = draft.protocol;

    if !capability_enabled(protocol, ConnectionCapability::Proxy) {
        let proxy_used = draft.proxy_type != "none"
            || !draft.proxy_host.trim().is_empty()
            || !draft.proxy_username.trim().is_empty()
            || !draft.proxy_password.is_empty();
        if proxy_used {
            return Err(AppError::InvalidPayload(format!(
                "Protocol `{}` does not support configurable capability `proxy`",
                protocol_label(protocol)
            )));
        }
    }

    if !capability_enabled(protocol, ConnectionCapability::StrictRemoteIdentity)
        && draft.ssh_strict_host_key
    {
        return Err(AppError::InvalidPayload(format!(
            "Protocol `{}` does not support configurable capability `strictRemoteIdentity`",
            protocol_label(protocol)
        )));
    }

    if !capability_enabled(protocol, ConnectionCapability::Retry) {
        let retry_used = draft.retry_max_attempts != DEFAULT_RETRY_MAX_ATTEMPTS
            || draft.retry_backoff_base_ms != DEFAULT_RETRY_BACKOFF_BASE_MS
            || draft.retry_backoff_max_ms != DEFAULT_RETRY_BACKOFF_MAX_MS
            || (draft.retry_jitter_ratio - DEFAULT_RETRY_JITTER_RATIO).abs() > f64::EPSILON
            || draft.route_probe_timeout_ms != DEFAULT_ROUTE_PROBE_TIMEOUT_MS
            || draft.route_health_window_ms != DEFAULT_ROUTE_HEALTH_WINDOW_MS;
        if retry_used {
            return Err(AppError::InvalidPayload(format!(
                "Protocol `{}` does not support configurable capability `retry`",
                protocol_label(protocol)
            )));
        }
    }

    if !capability_enabled(protocol, ConnectionCapability::Keepalive)
        && draft.ssh_keepalive_seconds != DISABLED_KEEPALIVE_SECONDS
    {
        return Err(AppError::InvalidPayload(format!(
            "Protocol `{}` does not support configurable capability `keepalive`",
            protocol_label(protocol)
        )));
    }

    if protocol == ConnectionProtocol::Rdp && draft.rdp_admin_mode {
        return Err(AppError::InvalidPayload(
            "Protocol `rdp` does not support configurable capability `adminSession`"
                .to_string(),
        ));
    }

    if matches!(protocol, ConnectionProtocol::Rdp | ConnectionProtocol::Vnc)
        && desktop_transport_override_requested(draft)
    {
        return Err(AppError::InvalidPayload(format!(
            "Protocol `{}` does not support configurable desktop transport overrides beyond tcp/proxy",
            protocol_label(protocol)
        )));
    }

    Ok(())
}

fn desktop_transport_override_requested(draft: &ConnectionConfigDraftDto) -> bool {
    draft.quic_enabled || draft.nat_mode != "off"
}

pub fn capability_enabled(protocol: ConnectionProtocol, capability: ConnectionCapability) -> bool {
    match protocol {
        ConnectionProtocol::Ssh => matches!(
            capability,
            ConnectionCapability::Terminal
                | ConnectionCapability::RemoteExec
                | ConnectionCapability::RemoteFs
                | ConnectionCapability::PortForward
                | ConnectionCapability::StrictRemoteIdentity
                | ConnectionCapability::Proxy
                | ConnectionCapability::Retry
                | ConnectionCapability::Keepalive
        ),
        ConnectionProtocol::Mosh => matches!(
            capability,
            ConnectionCapability::Terminal
                | ConnectionCapability::StrictRemoteIdentity
                | ConnectionCapability::Proxy
                | ConnectionCapability::Retry
                | ConnectionCapability::Keepalive
        ),
        ConnectionProtocol::Telnet | ConnectionProtocol::Rlogin => matches!(
            capability,
            ConnectionCapability::Terminal
                | ConnectionCapability::Proxy
                | ConnectionCapability::Retry
                | ConnectionCapability::Keepalive
        ),
        ConnectionProtocol::Serial => matches!(capability, ConnectionCapability::Terminal),
        ConnectionProtocol::Rdp | ConnectionProtocol::Vnc => matches!(
            capability,
            ConnectionCapability::Desktop
                | ConnectionCapability::StrictRemoteIdentity
                | ConnectionCapability::Proxy
                | ConnectionCapability::Retry
        ),
    }
}

fn protocol_label(protocol: ConnectionProtocol) -> &'static str {
    match protocol {
        ConnectionProtocol::Ssh => "ssh",
        ConnectionProtocol::Mosh => "mosh",
        ConnectionProtocol::Telnet => "telnet",
        ConnectionProtocol::Rlogin => "rlogin",
        ConnectionProtocol::Serial => "serial",
        ConnectionProtocol::Rdp => "rdp",
        ConnectionProtocol::Vnc => "vnc",
    }
}

#[cfg(test)]
mod tests {
    use super::{build_capability_registry, capability_enabled, validate_draft_against_capabilities};
    use crate::types::{
        ConnectionCapability, ConnectionConfigDraftDto, ConnectionProtocol, LegacyLoginMode,
        SshAuthMode, VncConfigDto,
    };

    fn sample_draft(protocol: ConnectionProtocol) -> ConnectionConfigDraftDto {
        ConnectionConfigDraftDto {
            name: "demo".to_string(),
            protocol,
            host: "example.test".to_string(),
            port: 22,
            remark: String::new(),
            ssh_auth_mode: SshAuthMode::Password,
            username: "demo".to_string(),
            password: String::new(),
            private_key: String::new(),
            private_key_passphrase: String::new(),
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm-256color".to_string(),
            startup_command: String::new(),
            proxy_type: "none".to_string(),
            proxy_host: String::new(),
            proxy_port: 1080,
            proxy_username: String::new(),
            proxy_password: String::new(),
            retry_max_attempts: 3,
            retry_backoff_base_ms: 500,
            retry_backoff_max_ms: 5000,
            retry_jitter_ratio: 0.15,
            route_probe_timeout_ms: 2000,
            route_health_window_ms: 15000,
            tunnel_enabled: false,
            tunnel_host: String::new(),
            tunnel_port: 22,
            rdp_resolution: "1920x1080".to_string(),
            rdp_fullscreen: false,
            rdp_map_clipboard: true,
            rdp_local_drives: false,
            rdp_smart_acceleration: true,
            ssh_agent_forward: false,
            ssh_compression: false,
            ssh_strict_host_key: false,
            ssh_x11_forward: false,
            ssh_keepalive_seconds: 30,
            mosh_ssh_port: 22,
            mosh_predict_mode: "adaptive".to_string(),
            mosh_server_command: String::new(),
            mosh_udp_port_range: String::new(),
            legacy_login_mode: LegacyLoginMode::Interactive,
            serial_data_bits: 8,
            serial_stop_bits: "1".to_string(),
            serial_parity: "none".to_string(),
            serial_flow_control: "none".to_string(),
            serial_local_echo: false,
            serial_rts_on_connect: true,
            serial_dtr_on_connect: true,
            rdp_domain: String::new(),
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            rdp_dynamic_resize: true,
            rdp_printer_redirect: false,
            rdp_target_fps: 30,
            rdp_backup_targets: String::new(),
            rdp_auto_reconnect: true,
            rdp_connect_timeout_ms: 8000,
            rdp_health_check_ms: 5000,
            rdp_legacy_security_enabled: false,
            rdp_tls_validation: "systemOrTrustStore".to_string(),
            vnc: VncConfigDto::default(),
            transport_priority: "tcp".to_string(),
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: String::new(),
            turn_servers: String::new(),
            relay_endpoint: String::new(),
            relay_token: String::new(),
        }
    }

    #[test]
    fn contract_capability_registry_is_closed_loop_for_enabled_items() {
        let registry = build_capability_registry();
        assert_eq!(registry.len(), 7);
        for protocol_entry in registry {
            for capability in protocol_entry.capabilities {
                if capability.declared {
                    assert!(capability.configurable);
                    assert!(capability.executable);
                    assert!(capability.observable);
                }
            }
        }
    }

    #[test]
    fn serial_protocol_does_not_expose_proxy_capability() {
        assert!(!capability_enabled(
            ConnectionProtocol::Serial,
            ConnectionCapability::Proxy
        ));
        assert!(capability_enabled(
            ConnectionProtocol::Serial,
            ConnectionCapability::Terminal
        ));
    }

    #[test]
    fn desktop_protocol_does_not_expose_generic_keepalive_capability() {
        assert!(!capability_enabled(
            ConnectionProtocol::Rdp,
            ConnectionCapability::Keepalive
        ));
        assert!(!capability_enabled(
            ConnectionProtocol::Vnc,
            ConnectionCapability::Keepalive
        ));
    }

    #[test]
    fn rdp_admin_session_is_rejected_at_configuration_boundary() {
        let mut draft = sample_draft(ConnectionProtocol::Rdp);
        draft.rdp_admin_mode = true;

        let error = validate_draft_against_capabilities(&draft)
            .unwrap_err()
            .to_string();

        assert!(error.contains("adminSession"));
    }

    #[test]
    fn desktop_transport_override_is_rejected_at_configuration_boundary() {
        let mut draft = sample_draft(ConnectionProtocol::Vnc);
        draft.nat_mode = "relay".to_string();

        let error = validate_draft_against_capabilities(&draft)
            .unwrap_err()
            .to_string();

        assert!(error.contains("desktop transport overrides"));
    }

    #[test]
    fn disabled_keepalive_is_accepted_for_protocols_without_keepalive_support() {
        let mut draft = sample_draft(ConnectionProtocol::Rdp);
        draft.ssh_keepalive_seconds = 0;

        assert!(validate_draft_against_capabilities(&draft).is_ok());
    }
}
