use super::{DesktopConnectRequest, OpenSessionRequest};
use crate::protocols::shared::desktop::{
    DesktopDisplaySize, DesktopProxyOptions, DesktopProxyType, RdpConnectOptions, VncAuthMode,
    VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy, VncPreferredEncoding,
    VncTlsMode, DEFAULT_DESKTOP_HEIGHT, DEFAULT_DESKTOP_WIDTH,
};
use crate::services::ssh::SshConnectionOptions;
use crate::services::MoshConnectionOptions;
use crate::types::ConnectionConfigNodeDto;

pub(super) fn ssh_options_from_connection(
    config: &ConnectionConfigNodeDto,
) -> SshConnectionOptions {
    SshConnectionOptions {
        host: config.host.clone(),
        port: config.port as u16,
        username: config.username.clone(),
        ssh_auth_mode: config.ssh_auth_mode,
        password: non_empty(&config.password),
        key_path: None,
        private_key: non_empty(&config.private_key),
        private_key_passphrase: non_empty(&config.private_key_passphrase),
        keepalive_seconds: (config.ssh_keepalive_seconds > 0)
            .then_some(config.ssh_keepalive_seconds as u64),
        initial_rows: Some(32),
        initial_cols: Some(120),
        proxy: build_proxy_from_config(config),
        terminal_encoding: Some(config.terminal_encoding.clone()),
        terminal_type: Some(config.terminal_type.clone()),
        startup_command: Some(config.startup_command.clone()),
        ssh_strict_host_key: config.ssh_strict_host_key,
    }
}

pub(super) fn mosh_options_from_connection(
    config: &ConnectionConfigNodeDto,
) -> MoshConnectionOptions {
    MoshConnectionOptions {
        host: config.host.clone(),
        username: config.username.clone(),
        ssh_auth_mode: config.ssh_auth_mode,
        password: non_empty(&config.password),
        key_path: None,
        private_key: non_empty(&config.private_key),
        private_key_passphrase: non_empty(&config.private_key_passphrase),
        ssh_strict_host_key: config.ssh_strict_host_key,
        ssh_port: if config.mosh_ssh_port > 0 {
            config.mosh_ssh_port as u16
        } else {
            22
        },
        predict_mode: if config.mosh_predict_mode.trim().is_empty() {
            "adaptive".to_string()
        } else {
            config.mosh_predict_mode.clone()
        },
        server_command: config.mosh_server_command.clone(),
        udp_port_range: config.mosh_udp_port_range.clone(),
        terminal_type: if config.terminal_type.trim().is_empty() {
            "xterm-256color".to_string()
        } else {
            config.terminal_type.clone()
        },
        startup_command: config.startup_command.clone(),
        keepalive_seconds: (config.ssh_keepalive_seconds > 0)
            .then_some(config.ssh_keepalive_seconds as u64),
        initial_rows: 32,
        initial_cols: 120,
        udp_port: config.port as u16,
    }
}

pub(super) fn build_rdp_request(request: &DesktopConnectRequest) -> RdpConnectOptions {
    RdpConnectOptions {
        host: request.host.clone(),
        port: request.port,
        username: request.username.clone().unwrap_or_default(),
        password: request.password.clone(),
        proxy: build_proxy(request),
        display: DesktopDisplaySize::new(
            request.width.unwrap_or(DEFAULT_DESKTOP_WIDTH),
            request.height.unwrap_or(DEFAULT_DESKTOP_HEIGHT),
        ),
        fullscreen: request.fullscreen.unwrap_or(false),
        clipboard: request.clipboard.unwrap_or(true),
        local_drive_mapping: request.local_drive_mapping.unwrap_or(false),
        smart_acceleration: request.smart_acceleration.unwrap_or(false),
        transport_priority: parse_transport_priority(request.transport_priority.as_deref()),
        quic_enabled: request.quic_enabled.unwrap_or(false),
        nat_mode: normalize_nat_mode(request.nat_mode.as_deref()),
        stun_servers: parse_endpoint_list(request.stun_servers.as_deref()),
        turn_servers: parse_endpoint_list(request.turn_servers.as_deref()),
        relay_endpoint: request
            .relay_endpoint
            .clone()
            .filter(|value| !value.trim().is_empty()),
        relay_token: request
            .relay_token
            .clone()
            .filter(|value| !value.trim().is_empty()),
    }
}

pub(super) fn build_vnc_request(request: &DesktopConnectRequest) -> VncConnectOptions {
    let auth_mode = request
        .vnc_auth_mode
        .as_deref()
        .map(VncAuthMode::from_config)
        .unwrap_or(VncAuthMode::Auto);
    let encryption_policy = request
        .vnc_encryption_policy
        .as_deref()
        .map(VncEncryptionPolicy::from_config)
        .unwrap_or_else(|| vnc_encryption_policy_from_legacy_tls_mode(request.tls_mode.as_deref()));
    let tls_mode = request
        .tls_mode
        .as_deref()
        .map(VncTlsMode::from_config)
        .unwrap_or_else(|| encryption_policy.legacy_tls_mode());

    VncConnectOptions {
        host: request.host.clone(),
        port: request.port,
        username: request
            .username
            .clone()
            .filter(|value| !value.trim().is_empty()),
        password: request
            .password
            .clone()
            .filter(|value| !value.trim().is_empty()),
        proxy: build_proxy(request),
        display: DesktopDisplaySize::new(
            request.width.unwrap_or(DEFAULT_DESKTOP_WIDTH),
            request.height.unwrap_or(DEFAULT_DESKTOP_HEIGHT),
        ),
        fullscreen: request.fullscreen.unwrap_or(false),
        clipboard: request.clipboard.unwrap_or(true),
        view_only: request.view_only.unwrap_or(false),
        shared_session: request.shared_session.unwrap_or(true),
        preferred_encoding: request
            .preferred_encoding
            .as_deref()
            .map(VncPreferredEncoding::from_config)
            .unwrap_or(VncPreferredEncoding::Auto),
        color_level: request
            .color_level
            .as_deref()
            .map(VncColorLevel::from_config)
            .unwrap_or(VncColorLevel::Full),
        compression_level: request.compression_level.unwrap_or(6).clamp(0, 9),
        quality_level: request.quality_level.unwrap_or(6).clamp(0, 9),
        cursor_mode: request
            .cursor_mode
            .as_deref()
            .map(VncCursorMode::from_config)
            .unwrap_or(VncCursorMode::Remote),
        auth_mode,
        encryption_policy,
        tls_mode,
        tls_server_name: request
            .tls_server_name
            .clone()
            .filter(|value| !value.trim().is_empty()),
        transport_priority: parse_transport_priority(request.transport_priority.as_deref()),
        quic_enabled: request.quic_enabled.unwrap_or(false),
        nat_mode: normalize_nat_mode(request.nat_mode.as_deref()),
        stun_servers: parse_endpoint_list(request.stun_servers.as_deref()),
        turn_servers: parse_endpoint_list(request.turn_servers.as_deref()),
        relay_endpoint: request
            .relay_endpoint
            .clone()
            .filter(|value| !value.trim().is_empty()),
        relay_token: request
            .relay_token
            .clone()
            .filter(|value| !value.trim().is_empty()),
    }
}

pub(super) fn build_proxy_from_open_request(
    request: &OpenSessionRequest,
) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        request.proxy_type.as_deref(),
        request.proxy_host.as_deref(),
        request.proxy_port,
        request.proxy_username.as_deref(),
        request.proxy_password.as_deref(),
    )
}

pub(super) fn build_proxy_from_config(
    config: &ConnectionConfigNodeDto,
) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        Some(config.proxy_type.as_str()),
        Some(config.proxy_host.as_str()),
        Some(config.proxy_port as u16),
        Some(config.proxy_username.as_str()),
        Some(config.proxy_password.as_str()),
    )
}

fn build_proxy(request: &DesktopConnectRequest) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        request.proxy_type.as_deref(),
        request.proxy_host.as_deref(),
        request.proxy_port,
        request.proxy_username.as_deref(),
        request.proxy_password.as_deref(),
    )
}

fn build_proxy_from_parts(
    proxy_type: Option<&str>,
    proxy_host: Option<&str>,
    proxy_port: Option<u16>,
    proxy_username: Option<&str>,
    proxy_password: Option<&str>,
) -> Option<DesktopProxyOptions> {
    let proxy_type = DesktopProxyType::from_config(proxy_type.unwrap_or_default())?;
    let host = proxy_host?.trim();
    if host.is_empty() {
        return None;
    }

    Some(DesktopProxyOptions {
        proxy_type,
        host: host.to_string(),
        port: proxy_port.unwrap_or(0),
        username: proxy_username
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string),
        password: proxy_password
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string),
    })
}

fn vnc_encryption_policy_from_legacy_tls_mode(value: Option<&str>) -> VncEncryptionPolicy {
    match value
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "require" => VncEncryptionPolicy::AlwaysOn,
        "off" => VncEncryptionPolicy::PreferOff,
        _ => VncEncryptionPolicy::ServerChoice,
    }
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn parse_transport_priority(value: Option<&str>) -> Vec<String> {
    let mut next = Vec::new();
    if let Some(value) = value {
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
            if !next.contains(&token) {
                next.push(token);
            }
        }
    }
    if next.is_empty() {
        vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()]
    } else {
        next
    }
}

fn normalize_nat_mode(value: Option<&str>) -> String {
    match value
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "stun-turn" => "stun-turn".to_string(),
        "relay" => "relay".to_string(),
        _ => "off".to_string(),
    }
}

fn parse_endpoint_list(value: Option<&str>) -> Vec<String> {
    value
        .unwrap_or_default()
        .split([',', ';', '\n', '\r'])
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(str::to_string)
        .collect()
}
