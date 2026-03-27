use crate::types::ConnectionConfigNodeDto;

use super::common::{
    non_empty_secret, normalize_nat_mode, parse_backup_targets, parse_display_size,
    parse_endpoint_list, parse_transport_priority, DesktopDisplaySize,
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
    pub tls_validation: String,
    pub display: DesktopDisplaySize,
    pub fullscreen: bool,
    pub dynamic_resize: bool,
    pub clipboard: bool,
    pub local_drive_mapping: bool,
    pub printer_redirect: bool,
    pub smart_acceleration: bool,
    pub target_fps: u16,
    pub auto_reconnect: bool,
    pub connect_timeout_ms: u32,
    pub health_check_ms: u32,
    pub backup_targets: Vec<crate::protocols::shared::desktop::DesktopEndpointTarget>,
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
            strict_remote_identity: config.rdp_tls_validation != "insecureNoValidation",
            tls_server_name: non_empty_secret(&config.host),
            tls_validation: config.rdp_tls_validation.clone(),
            display: parse_display_size(&config.rdp_resolution),
            fullscreen: config.rdp_fullscreen,
            dynamic_resize: config.rdp_dynamic_resize,
            clipboard: config.rdp_map_clipboard,
            local_drive_mapping: config.rdp_local_drives,
            printer_redirect: config.rdp_printer_redirect,
            smart_acceleration: config.rdp_smart_acceleration,
            target_fps: config.rdp_target_fps.clamp(1, 144) as u16,
            auto_reconnect: config.rdp_auto_reconnect,
            connect_timeout_ms: config.rdp_connect_timeout_ms.clamp(1000, 60000) as u32,
            health_check_ms: config.rdp_health_check_ms.clamp(1000, 60000) as u32,
            backup_targets: parse_backup_targets(&config.rdp_backup_targets, config.port as u16),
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
