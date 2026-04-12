use super::OpenSessionRequest;
use crate::protocols::shared::desktop::{
    proxy_options_from_connection, proxy_options_from_fields, DesktopProxyOptions,
};
use crate::services::ssh::SshConnectionOptions;
use crate::services::MoshConnectionOptions;
use crate::types::ConnectionConfigNodeDto;

pub(super) fn ssh_options_from_connection(
    config: &ConnectionConfigNodeDto,
    port: u16,
) -> SshConnectionOptions {
    SshConnectionOptions {
        host: config.host.clone(),
        port,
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
    udp_port: u16,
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
        ssh_port: u16::try_from(config.mosh_ssh_port)
            .ok()
            .filter(|port| *port > 0)
            .unwrap_or(22),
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
        proxy: build_proxy_from_config(config),
        initial_rows: 32,
        initial_cols: 120,
        udp_port,
    }
}

pub(super) fn build_proxy_from_open_request(
    request: &OpenSessionRequest,
) -> Option<DesktopProxyOptions> {
    proxy_options_from_fields(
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
    proxy_options_from_connection(config)
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}
