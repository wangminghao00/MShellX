use super::OpenSessionRequest;
use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopProxyType};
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

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}
