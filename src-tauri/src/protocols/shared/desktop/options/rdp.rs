use crate::types::ConnectionConfigNodeDto;

use super::common::{
    non_empty_secret, normalize_nat_mode, parse_display_size, parse_endpoint_list,
    parse_transport_priority, DesktopDisplaySize,
};
use super::proxy::{DesktopProxyOptions, DesktopProxyType};

#[derive(Debug, Clone)]
pub struct RdpConnectOptions {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: Option<String>,
    pub proxy: Option<DesktopProxyOptions>,
    pub strict_remote_identity: bool,
    pub tls_server_name: Option<String>,
    pub display: DesktopDisplaySize,
    pub fullscreen: bool,
    pub clipboard: bool,
    pub local_drive_mapping: bool,
    pub smart_acceleration: bool,
    pub transport_priority: Vec<String>,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: Vec<String>,
    pub turn_servers: Vec<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

impl RdpConnectOptions {
    pub fn from_connection(config: &ConnectionConfigNodeDto) -> Self {
        Self {
            host: config.host.clone(),
            port: config.port as u16,
            username: config.username.clone(),
            password: non_empty_secret(&config.password),
            proxy: proxy_from_connection(config),
            strict_remote_identity: config.ssh_strict_host_key,
            tls_server_name: non_empty_secret(&config.host),
            display: parse_display_size(&config.rdp_resolution),
            fullscreen: config.rdp_fullscreen,
            clipboard: config.rdp_map_clipboard,
            local_drive_mapping: config.rdp_local_drives,
            smart_acceleration: config.rdp_smart_acceleration,
            transport_priority: parse_transport_priority(&config.transport_priority),
            quic_enabled: config.quic_enabled,
            nat_mode: normalize_nat_mode(&config.nat_mode),
            stun_servers: parse_endpoint_list(&config.stun_servers),
            turn_servers: parse_endpoint_list(&config.turn_servers),
            relay_endpoint: non_empty_secret(&config.relay_endpoint),
            relay_token: non_empty_secret(&config.relay_token),
        }
    }
}

fn proxy_from_connection(config: &ConnectionConfigNodeDto) -> Option<DesktopProxyOptions> {
    let proxy_type = DesktopProxyType::from_config(&config.proxy_type)?;
    let host = config.proxy_host.trim();
    if host.is_empty() {
        return None;
    }

    Some(DesktopProxyOptions {
        proxy_type,
        host: host.to_string(),
        port: config.proxy_port as u16,
        username: non_empty_secret(&config.proxy_username),
        password: non_empty_secret(&config.proxy_password),
    })
}
