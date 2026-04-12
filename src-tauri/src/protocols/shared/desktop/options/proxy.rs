use serde::{Deserialize, Serialize};

use crate::types::ConnectionConfigNodeDto;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DesktopProxyType {
    Http,
    Socks5,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProxyOptions {
    pub proxy_type: DesktopProxyType,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
}

impl DesktopProxyType {
    pub fn from_config(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "http" => Some(Self::Http),
            "socks5" => Some(Self::Socks5),
            _ => None,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Http => "http",
            Self::Socks5 => "socks5",
        }
    }
}

pub fn proxy_options_from_fields(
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
        username: non_empty_trimmed(proxy_username),
        password: non_empty_trimmed(proxy_password),
    })
}

pub fn proxy_options_from_connection(
    config: &ConnectionConfigNodeDto,
) -> Option<DesktopProxyOptions> {
    proxy_options_from_fields(
        Some(config.proxy_type.as_str()),
        Some(config.proxy_host.as_str()),
        Some(config.proxy_port as u16),
        Some(config.proxy_username.as_str()),
        Some(config.proxy_password.as_str()),
    )
}

pub fn parse_proxy_auto_config(value: &str) -> Option<DesktopProxyOptions> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    let (scheme, authority) = if let Some((raw_scheme, raw_rest)) = trimmed.split_once("://") {
        (raw_scheme.trim(), raw_rest.trim())
    } else {
        ("http", trimmed)
    };
    let proxy_type = DesktopProxyType::from_config(scheme)?;
    let authority = authority
        .split(['/', ';', ' '])
        .find(|segment| !segment.trim().is_empty())
        .unwrap_or(authority)
        .trim();
    let (credentials, host_port) = authority
        .rsplit_once('@')
        .map_or((None, authority), |(creds, host)| {
            (Some(creds.trim()), host.trim())
        });
    let (host, port) = parse_proxy_host_port(host_port, proxy_type)?;
    let (username, password) = credentials
        .and_then(parse_proxy_credentials)
        .unwrap_or((None, None));

    Some(DesktopProxyOptions {
        proxy_type,
        host,
        port,
        username,
        password,
    })
}

fn non_empty_trimmed(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn parse_proxy_host_port(value: &str, proxy_type: DesktopProxyType) -> Option<(String, u16)> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(rest) = trimmed.strip_prefix('[') {
        let (host, port) = rest.split_once(']')?;
        let parsed_port = port
            .strip_prefix(':')
            .and_then(|current| current.parse::<u16>().ok())
            .unwrap_or_else(|| default_proxy_port(proxy_type));
        return Some((host.to_string(), parsed_port));
    }

    if let Some((host, port)) = trimmed.rsplit_once(':') {
        if !host.is_empty() {
            if let Ok(parsed_port) = port.parse::<u16>() {
                return Some((host.to_string(), parsed_port));
            }
        }
    }

    Some((trimmed.to_string(), default_proxy_port(proxy_type)))
}

fn parse_proxy_credentials(value: &str) -> Option<(Option<String>, Option<String>)> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    let (username, password) = trimmed
        .split_once(':')
        .map_or((trimmed, ""), |(user, pass)| (user.trim(), pass.trim()));

    Some((
        (!username.is_empty()).then(|| username.to_string()),
        (!password.is_empty()).then(|| password.to_string()),
    ))
}

fn default_proxy_port(proxy_type: DesktopProxyType) -> u16 {
    match proxy_type {
        DesktopProxyType::Http => 8080,
        DesktopProxyType::Socks5 => 1080,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        parse_proxy_auto_config, proxy_options_from_connection, proxy_options_from_fields,
        DesktopProxyOptions, DesktopProxyType,
    };
    use crate::types::{
        create_default_vnc_config, ConnectionConfigNodeDto, ConnectionNodeKind, ConnectionProtocol,
        SshAuthMode,
    };

    #[test]
    fn proxy_options_from_fields_trims_host_and_credentials() {
        let proxy = proxy_options_from_fields(
            Some("socks5"),
            Some("  proxy.example.test  "),
            Some(1085),
            Some("  user  "),
            Some("  pass  "),
        )
        .expect("proxy should decode");

        assert_eq!(proxy.proxy_type, DesktopProxyType::Socks5);
        assert_eq!(proxy.host, "proxy.example.test");
        assert_eq!(proxy.port, 1085);
        assert_eq!(proxy.username.as_deref(), Some("user"));
        assert_eq!(proxy.password.as_deref(), Some("pass"));
    }

    #[test]
    fn proxy_options_from_fields_returns_none_for_empty_host() {
        assert!(proxy_options_from_fields(
            Some("http"),
            Some("   "),
            Some(8080),
            Some("user"),
            Some("pass"),
        )
        .is_none());
    }

    #[test]
    fn proxy_options_from_connection_uses_connection_proxy_fields() {
        let mut config = sample_connection_config();
        config.proxy_type = "http".to_string();
        config.proxy_host = " proxy.test ".to_string();
        config.proxy_port = 8080;
        config.proxy_username = " svc ".to_string();
        config.proxy_password = " secret ".to_string();

        let proxy = proxy_options_from_connection(&config).expect("proxy should exist");

        assert_eq!(
            proxy,
            DesktopProxyOptions {
                proxy_type: DesktopProxyType::Http,
                host: "proxy.test".to_string(),
                port: 8080,
                username: Some("svc".to_string()),
                password: Some("secret".to_string()),
            }
        );
    }

    #[test]
    fn parse_proxy_auto_config_supports_ipv6_and_default_ports() {
        let ipv6_proxy = parse_proxy_auto_config("socks5://svc:secret@[2001:db8::5]")
            .expect("ipv6 proxy should decode");
        let http_proxy =
            parse_proxy_auto_config("proxy.example.test/path").expect("http proxy should decode");

        assert_eq!(
            ipv6_proxy,
            DesktopProxyOptions {
                proxy_type: DesktopProxyType::Socks5,
                host: "2001:db8::5".to_string(),
                port: 1080,
                username: Some("svc".to_string()),
                password: Some("secret".to_string()),
            }
        );
        assert_eq!(
            http_proxy,
            DesktopProxyOptions {
                proxy_type: DesktopProxyType::Http,
                host: "proxy.example.test".to_string(),
                port: 8080,
                username: None,
                password: None,
            }
        );
    }

    fn sample_connection_config() -> ConnectionConfigNodeDto {
        ConnectionConfigNodeDto {
            id: "conn-1".to_string(),
            kind: ConnectionNodeKind::Config,
            parent_id: None,
            name: "Connection".to_string(),
            created_at: 0,
            updated_at: 0,
            protocol: ConnectionProtocol::Ssh,
            host: "example.test".to_string(),
            port: 22,
            remark: String::new(),
            username: "demo".to_string(),
            password: "secret".to_string(),
            private_key: String::new(),
            private_key_passphrase: String::new(),
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm-256color".to_string(),
            startup_command: String::new(),
            proxy_type: String::new(),
            proxy_host: String::new(),
            proxy_port: 0,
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
            tunnel_port: 0,
            rdp_resolution: "1280x720".to_string(),
            rdp_fullscreen: false,
            rdp_map_clipboard: true,
            rdp_local_drives: false,
            rdp_smart_acceleration: true,
            ssh_auth_mode: SshAuthMode::Password,
            ssh_agent_forward: false,
            ssh_compression: false,
            ssh_strict_host_key: true,
            ssh_x11_forward: false,
            ssh_keepalive_seconds: 30,
            mosh_ssh_port: 2222,
            mosh_predict_mode: "adaptive".to_string(),
            mosh_server_command: String::new(),
            mosh_udp_port_range: String::new(),
            legacy_login_mode: crate::types::LegacyLoginMode::Interactive,
            serial_data_bits: 8,
            serial_stop_bits: "1".to_string(),
            serial_parity: "none".to_string(),
            serial_flow_control: "none".to_string(),
            serial_local_echo: false,
            serial_rts_on_connect: false,
            serial_dtr_on_connect: false,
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
            vnc: create_default_vnc_config(),
            transport_priority: "tcp".to_string(),
            quic_enabled: false,
            nat_mode: "off".to_string(),
            stun_servers: String::new(),
            turn_servers: String::new(),
            relay_endpoint: String::new(),
            relay_token: String::new(),
        }
    }
}
