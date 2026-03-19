use crate::types::{ConnectionConfigDraftDto, ConnectionProtocol, SshAuthMode};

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
    draft.vnc_schema_version = 2;
    draft.vnc_labels = draft
        .vnc_labels
        .into_iter()
        .map(|label| label.trim().to_string())
        .filter(|label| !label.is_empty())
        .collect();
    draft.mosh_predict_mode = blank_as(draft.mosh_predict_mode, "adaptive");
    draft.mosh_server_command = draft.mosh_server_command.trim().to_string();
    draft.mosh_udp_port_range = draft.mosh_udp_port_range.trim().to_string();
    draft.serial_stop_bits = blank_as(draft.serial_stop_bits, "1");
    draft.serial_parity = blank_as(draft.serial_parity, "none");
    draft.serial_flow_control = blank_as(draft.serial_flow_control, "none");
    draft.vnc_preferred_encoding = blank_as(draft.vnc_preferred_encoding, "auto");
    draft.vnc_color_level = blank_as(draft.vnc_color_level, "full");
    draft.vnc_cursor_mode = blank_as(draft.vnc_cursor_mode, "remote");
    draft.vnc_tls_mode = blank_as(draft.vnc_tls_mode, "auto");
    draft.vnc_tls_server_name = draft.vnc_tls_server_name.trim().to_string();
    draft.vnc_auth_mode = blank_as(draft.vnc_auth_mode, "auto");
    draft.vnc_encryption_policy = blank_as(draft.vnc_encryption_policy, "serverChoice");
    draft.vnc_picture_quality = blank_as(draft.vnc_picture_quality, "auto");
    draft.vnc_scaling_mode = blank_as(draft.vnc_scaling_mode, "fit");
    sanitize_vnc_advanced_options(&mut draft);
    draft.transport_priority = normalize_transport_priority_csv(&draft.transport_priority);
    draft.nat_mode = normalize_nat_mode(&draft.nat_mode);
    draft.stun_servers = normalize_endpoint_list_csv(&draft.stun_servers);
    draft.turn_servers = normalize_endpoint_list_csv(&draft.turn_servers);
    draft.relay_endpoint = draft.relay_endpoint.trim().to_string();
    draft.relay_token = draft.relay_token.trim().to_string();
    draft.port = draft.port.clamp(1, 65535);
    draft.proxy_port = draft.proxy_port.clamp(1, 65535);
    draft.tunnel_port = draft.tunnel_port.clamp(1, 65535);
    draft.serial_data_bits = draft.serial_data_bits.clamp(5, 8);
    draft.ssh_keepalive_seconds = draft.ssh_keepalive_seconds.clamp(0, 3600);
    draft.mosh_ssh_port = draft.mosh_ssh_port.clamp(1, 65535);
    draft.vnc_compression_level = draft.vnc_compression_level.clamp(0, 9);
    draft.vnc_quality_level = draft.vnc_quality_level.clamp(0, 9);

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
    }

    if draft.protocol != ConnectionProtocol::Vnc {
        draft.vnc_schema_version = 2;
        draft.vnc_labels.clear();
        draft.vnc_view_only = false;
        draft.vnc_shared_session = true;
        draft.vnc_fullscreen = false;
        draft.vnc_map_clipboard = true;
        draft.vnc_picture_quality = "auto".to_string();
        draft.vnc_scaling_mode = "fit".to_string();
        draft.vnc_preserve_aspect_ratio = true;
        draft.vnc_key_passthrough = true;
        draft.vnc_preferred_encoding = "auto".to_string();
        draft.vnc_color_level = "full".to_string();
        draft.vnc_compression_level = 6;
        draft.vnc_quality_level = 6;
        draft.vnc_cursor_mode = "remote".to_string();
        draft.vnc_tls_mode = "auto".to_string();
        draft.vnc_tls_server_name.clear();
        draft.vnc_auth_mode = "auto".to_string();
        draft.vnc_encryption_policy = "serverChoice".to_string();
        draft.vnc_advanced_options.clear();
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
        "tcp,quic,relay".to_string()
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

fn sanitize_vnc_advanced_options(draft: &mut ConnectionConfigDraftDto) {
    let mut keys_to_remove = Vec::new();
    for (key, option) in draft.vnc_advanced_options.iter_mut() {
        if key.trim().is_empty() {
            keys_to_remove.push(key.clone());
            continue;
        }
        if !option.value.is_string() && !option.value.is_boolean() && !option.value.is_number() {
            option.value = serde_json::Value::String(String::new());
        }
    }
    for key in keys_to_remove {
        let _ = draft.vnc_advanced_options.remove(&key);
    }
}
