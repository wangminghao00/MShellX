use crate::types::{
    create_default_vnc_config, normalize_vnc_config, ConnectionConfigDraftDto, ConnectionProtocol,
    LegacyLoginMode, SshAuthMode,
};

pub(super) fn normalize_draft(mut draft: ConnectionConfigDraftDto) -> ConnectionConfigDraftDto {
    draft.name = draft.name.trim().to_string();
    draft.host = draft.host.trim().to_string();
    draft.remark = draft.remark.trim().to_string();
    draft.username = draft.username.trim().to_string();
    draft.terminal_encoding = blank_as(draft.terminal_encoding, "utf-8");
    draft.terminal_type = blank_as(draft.terminal_type, "xterm-256color");
    draft.startup_command = draft.startup_command.trim().to_string();
    draft.proxy_host = draft.proxy_host.trim().to_string();
    draft.proxy_username = draft.proxy_username.trim().to_string();
    draft.tunnel_host = draft.tunnel_host.trim().to_string();
    draft.rdp_resolution = blank_as(draft.rdp_resolution, "1920x1080");
    draft.rdp_domain = draft.rdp_domain.trim().to_string();
    draft.rdp_color_depth = blank_as(draft.rdp_color_depth, "32");
    draft.rdp_audio_mode = blank_as(draft.rdp_audio_mode, "redirect");
    draft.rdp_backup_targets = draft.rdp_backup_targets.trim().to_string();
    draft.rdp_target_fps = draft.rdp_target_fps.clamp(1, 144);
    draft.rdp_connect_timeout_ms = draft.rdp_connect_timeout_ms.clamp(1000, 60000);
    draft.rdp_health_check_ms = draft.rdp_health_check_ms.clamp(1000, 60000);
    draft.rdp_tls_validation = match draft.rdp_tls_validation.trim() {
        "insecureNoValidation" => "insecureNoValidation".to_string(),
        _ => "systemOrTrustStore".to_string(),
    };
    draft.vnc = normalize_vnc_config(draft.vnc);
    draft.mosh_predict_mode = blank_as(draft.mosh_predict_mode, "adaptive");
    draft.mosh_server_command = draft.mosh_server_command.trim().to_string();
    draft.mosh_udp_port_range = draft.mosh_udp_port_range.trim().to_string();
    draft.legacy_login_mode = normalize_legacy_login_mode(draft.legacy_login_mode);
    draft.serial_stop_bits = blank_as(draft.serial_stop_bits, "1");
    draft.serial_parity = blank_as(draft.serial_parity, "none");
    draft.serial_flow_control = blank_as(draft.serial_flow_control, "none");
    draft.transport_priority = normalize_transport_priority_csv(&draft.transport_priority);
    draft.nat_mode = normalize_nat_mode(&draft.nat_mode);
    draft.stun_servers = normalize_endpoint_list_csv(&draft.stun_servers);
    draft.turn_servers = normalize_endpoint_list_csv(&draft.turn_servers);
    draft.relay_endpoint = draft.relay_endpoint.trim().to_string();
    draft.relay_token = draft.relay_token.trim().to_string();
    draft.port = if draft.protocol == ConnectionProtocol::Serial {
        draft.port.clamp(1, 4_000_000)
    } else {
        draft.port.clamp(1, 65535)
    };
    draft.proxy_port = draft.proxy_port.clamp(1, 65535);
    draft.tunnel_port = draft.tunnel_port.clamp(1, 65535);
    draft.retry_max_attempts = draft.retry_max_attempts.clamp(0, 20);
    draft.retry_backoff_base_ms = draft.retry_backoff_base_ms.clamp(50, 60000);
    draft.retry_backoff_max_ms = draft.retry_backoff_max_ms.clamp(100, 300000);
    if draft.retry_backoff_max_ms < draft.retry_backoff_base_ms {
        draft.retry_backoff_max_ms = draft.retry_backoff_base_ms;
    }
    draft.retry_jitter_ratio = draft.retry_jitter_ratio.clamp(0.0, 1.0);
    draft.route_probe_timeout_ms = draft.route_probe_timeout_ms.clamp(250, 120000);
    draft.route_health_window_ms = draft.route_health_window_ms.clamp(1000, 300000);
    draft.serial_data_bits = draft.serial_data_bits.clamp(5, 8);
    draft.ssh_keepalive_seconds = draft.ssh_keepalive_seconds.clamp(0, 3600);
    draft.mosh_ssh_port = draft.mosh_ssh_port.clamp(1, 65535);

    if draft.ssh_auth_mode == SshAuthMode::PrivateKey {
        draft.password.clear();
    } else {
        draft.private_key.clear();
        draft.private_key_passphrase.clear();
    }

    if draft.proxy_type == "none" {
        draft.proxy_host.clear();
        draft.proxy_username.clear();
        draft.proxy_password.clear();
        draft.proxy_port = 1080;
    }

    if !draft.tunnel_enabled {
        draft.tunnel_host.clear();
        draft.tunnel_port = 22;
    }

    if draft.protocol != ConnectionProtocol::Mosh {
        draft.mosh_ssh_port = 22;
        draft.mosh_predict_mode = "adaptive".to_string();
        draft.mosh_server_command.clear();
        draft.mosh_udp_port_range.clear();
    }

    if draft.protocol != ConnectionProtocol::Telnet && draft.protocol != ConnectionProtocol::Rlogin
    {
        draft.legacy_login_mode = LegacyLoginMode::Interactive;
    }

    if draft.protocol != ConnectionProtocol::Serial {
        draft.serial_data_bits = 8;
        draft.serial_stop_bits = "1".to_string();
        draft.serial_parity = "none".to_string();
        draft.serial_flow_control = "none".to_string();
        draft.serial_local_echo = false;
        draft.serial_rts_on_connect = true;
        draft.serial_dtr_on_connect = true;
    }

    if draft.protocol != ConnectionProtocol::Rdp {
        draft.rdp_domain.clear();
        draft.rdp_color_depth = "32".to_string();
        draft.rdp_audio_mode = "redirect".to_string();
        draft.rdp_admin_mode = false;
        draft.rdp_dynamic_resize = true;
        draft.rdp_printer_redirect = false;
        draft.rdp_target_fps = 30;
        draft.rdp_backup_targets.clear();
        draft.rdp_auto_reconnect = true;
        draft.rdp_connect_timeout_ms = 8000;
        draft.rdp_health_check_ms = 5000;
        draft.rdp_legacy_security_enabled = false;
        draft.rdp_tls_validation = "systemOrTrustStore".to_string();
    }

    if draft.protocol != ConnectionProtocol::Vnc {
        draft.vnc = create_default_vnc_config();
    } else {
        draft.username.clear();
        draft.password.clear();
    }

    if draft.protocol != ConnectionProtocol::Ssh && draft.protocol != ConnectionProtocol::Mosh {
        draft.ssh_agent_forward = false;
        draft.ssh_compression = false;
        draft.ssh_strict_host_key = false;
        draft.ssh_x11_forward = false;
        draft.ssh_keepalive_seconds = 30;
    }

    if draft.protocol != ConnectionProtocol::Ssh
        && draft.protocol != ConnectionProtocol::Mosh
        && draft.protocol != ConnectionProtocol::Telnet
        && draft.protocol != ConnectionProtocol::Rlogin
        && draft.protocol != ConnectionProtocol::Serial
    {
        draft.terminal_type = "xterm-256color".to_string();
        draft.startup_command.clear();
    }

    draft
}

fn normalize_legacy_login_mode(mode: LegacyLoginMode) -> LegacyLoginMode {
    match mode {
        LegacyLoginMode::Interactive | LegacyLoginMode::AutoPrompt => mode,
    }
}

fn blank_as(value: String, fallback: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

fn normalize_transport_priority_csv(value: &str) -> String {
    let mut accepted = Vec::new();
    for token in value
        .split([',', ';', '|', '\n', '\r'])
        .map(|item| item.trim().to_ascii_lowercase())
    {
        if token.is_empty() {
            continue;
        }
        if !matches!(token.as_str(), "tcp" | "quic" | "relay") {
            continue;
        }
        if !accepted.contains(&token) {
            accepted.push(token);
        }
    }

    if accepted.is_empty() {
        "tcp".to_string()
    } else {
        accepted.join(",")
    }
}

fn normalize_nat_mode(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "stun-turn" => "stun-turn".to_string(),
        "relay" => "relay".to_string(),
        _ => "off".to_string(),
    }
}

fn normalize_endpoint_list_csv(value: &str) -> String {
    value
        .split([',', ';', '\n', '\r'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .collect::<Vec<_>>()
        .join(",")
}
