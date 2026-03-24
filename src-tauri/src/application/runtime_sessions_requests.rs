use serde::{Deserialize, Serialize};

use crate::types::{ConnectionProtocol, SshAuthMode};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalConnectRequest {
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub ssh_auth_mode: Option<SshAuthMode>,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: Option<bool>,
    pub mosh_ssh_port: Option<u16>,
    pub mosh_predict_mode: Option<String>,
    pub mosh_server_command: Option<String>,
    pub mosh_udp_port_range: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OpenSessionKind {
    Terminal,
    Desktop,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConnectRequest {
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub fullscreen: Option<bool>,
    pub clipboard: Option<bool>,
    pub local_drive_mapping: Option<bool>,
    pub smart_acceleration: Option<bool>,
    pub view_only: Option<bool>,
    pub shared_session: Option<bool>,
    pub preferred_encoding: Option<String>,
    pub color_level: Option<String>,
    pub compression_level: Option<u8>,
    pub quality_level: Option<u8>,
    pub cursor_mode: Option<String>,
    pub tls_mode: Option<String>,
    pub tls_server_name: Option<String>,
    pub vnc_auth_mode: Option<String>,
    pub vnc_encryption_policy: Option<String>,
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
    pub transport_priority: Option<String>,
    pub quic_enabled: Option<bool>,
    pub nat_mode: Option<String>,
    pub stun_servers: Option<String>,
    pub turn_servers: Option<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSessionRequest {
    pub kind: OpenSessionKind,
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub ssh_auth_mode: Option<SshAuthMode>,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: Option<bool>,
    pub mosh_ssh_port: Option<u16>,
    pub mosh_predict_mode: Option<String>,
    pub mosh_server_command: Option<String>,
    pub mosh_udp_port_range: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub fullscreen: Option<bool>,
    pub clipboard: Option<bool>,
    pub local_drive_mapping: Option<bool>,
    pub smart_acceleration: Option<bool>,
    pub view_only: Option<bool>,
    pub shared_session: Option<bool>,
    pub preferred_encoding: Option<String>,
    pub color_level: Option<String>,
    pub compression_level: Option<u8>,
    pub quality_level: Option<u8>,
    pub cursor_mode: Option<String>,
    pub tls_mode: Option<String>,
    pub tls_server_name: Option<String>,
    pub vnc_auth_mode: Option<String>,
    pub vnc_encryption_policy: Option<String>,
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
    pub transport_priority: Option<String>,
    pub quic_enabled: Option<bool>,
    pub nat_mode: Option<String>,
    pub stun_servers: Option<String>,
    pub turn_servers: Option<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

impl From<TerminalConnectRequest> for OpenSessionRequest {
    fn from(value: TerminalConnectRequest) -> Self {
        Self {
            kind: OpenSessionKind::Terminal,
            protocol: value.protocol,
            host: value.host,
            port: value.port,
            username: value.username,
            ssh_auth_mode: value.ssh_auth_mode,
            password: value.password,
            key_path: value.key_path,
            private_key: value.private_key,
            private_key_passphrase: value.private_key_passphrase,
            keepalive_seconds: value.keepalive_seconds,
            initial_rows: value.initial_rows,
            initial_cols: value.initial_cols,
            terminal_encoding: value.terminal_encoding,
            terminal_type: value.terminal_type,
            startup_command: value.startup_command,
            ssh_strict_host_key: value.ssh_strict_host_key,
            mosh_ssh_port: value.mosh_ssh_port,
            mosh_predict_mode: value.mosh_predict_mode,
            mosh_server_command: value.mosh_server_command,
            mosh_udp_port_range: value.mosh_udp_port_range,
            width: None,
            height: None,
            fullscreen: None,
            clipboard: None,
            local_drive_mapping: None,
            smart_acceleration: None,
            view_only: None,
            shared_session: None,
            preferred_encoding: None,
            color_level: None,
            compression_level: None,
            quality_level: None,
            cursor_mode: None,
            tls_mode: None,
            tls_server_name: None,
            vnc_auth_mode: None,
            vnc_encryption_policy: None,
            proxy_type: None,
            proxy_host: None,
            proxy_port: None,
            proxy_username: None,
            proxy_password: None,
            transport_priority: None,
            quic_enabled: None,
            nat_mode: None,
            stun_servers: None,
            turn_servers: None,
            relay_endpoint: None,
            relay_token: None,
        }
    }
}

impl From<DesktopConnectRequest> for OpenSessionRequest {
    fn from(value: DesktopConnectRequest) -> Self {
        Self {
            kind: OpenSessionKind::Desktop,
            protocol: value.protocol,
            host: value.host,
            port: value.port,
            username: value.username,
            ssh_auth_mode: None,
            password: value.password,
            key_path: None,
            private_key: None,
            private_key_passphrase: None,
            keepalive_seconds: None,
            initial_rows: None,
            initial_cols: None,
            terminal_encoding: None,
            terminal_type: None,
            startup_command: None,
            ssh_strict_host_key: None,
            mosh_ssh_port: None,
            mosh_predict_mode: None,
            mosh_server_command: None,
            mosh_udp_port_range: None,
            width: value.width,
            height: value.height,
            fullscreen: value.fullscreen,
            clipboard: value.clipboard,
            local_drive_mapping: value.local_drive_mapping,
            smart_acceleration: value.smart_acceleration,
            view_only: value.view_only,
            shared_session: value.shared_session,
            preferred_encoding: value.preferred_encoding,
            color_level: value.color_level,
            compression_level: value.compression_level,
            quality_level: value.quality_level,
            cursor_mode: value.cursor_mode,
            tls_mode: value.tls_mode,
            tls_server_name: value.tls_server_name,
            vnc_auth_mode: value.vnc_auth_mode,
            vnc_encryption_policy: value.vnc_encryption_policy,
            proxy_type: value.proxy_type,
            proxy_host: value.proxy_host,
            proxy_port: value.proxy_port,
            proxy_username: value.proxy_username,
            proxy_password: value.proxy_password,
            transport_priority: value.transport_priority,
            quic_enabled: value.quic_enabled,
            nat_mode: value.nat_mode,
            stun_servers: value.stun_servers,
            turn_servers: value.turn_servers,
            relay_endpoint: value.relay_endpoint,
            relay_token: value.relay_token,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        DesktopConnectRequest, OpenSessionKind, OpenSessionRequest, TerminalConnectRequest,
    };
    use crate::types::{ConnectionProtocol, SshAuthMode};

    #[test]
    fn contract_terminal_connect_request_serializes_optional_ssh_fields() {
        let request = TerminalConnectRequest {
            protocol: ConnectionProtocol::Ssh,
            host: "10.0.0.8".to_string(),
            port: 22,
            username: Some("ubuntu".to_string()),
            ssh_auth_mode: Some(SshAuthMode::PrivateKey),
            password: None,
            key_path: Some("C:/keys/id_ed25519".to_string()),
            private_key: None,
            private_key_passphrase: None,
            keepalive_seconds: Some(30),
            initial_rows: Some(32),
            initial_cols: Some(120),
            terminal_encoding: Some("utf-8".to_string()),
            terminal_type: Some("xterm-256color".to_string()),
            startup_command: Some("htop".to_string()),
            ssh_strict_host_key: Some(true),
            mosh_ssh_port: None,
            mosh_predict_mode: None,
            mosh_server_command: None,
            mosh_udp_port_range: None,
        };

        let encoded =
            serde_json::to_value(request).expect("terminal connect request should encode");

        assert_eq!(encoded["protocol"], json!("ssh"));
        assert_eq!(encoded["host"], json!("10.0.0.8"));
        assert_eq!(encoded["sshAuthMode"], json!("privateKey"));
        assert_eq!(encoded["keyPath"], json!("C:/keys/id_ed25519"));
        assert_eq!(encoded["startupCommand"], json!("htop"));
    }

    #[test]
    fn contract_desktop_connect_request_deserializes_proxy_and_vnc_fields() {
        let decoded: DesktopConnectRequest = serde_json::from_value(json!({
            "protocol": "vnc",
            "host": "10.0.0.9",
            "port": 5900,
            "username": "demo",
            "password": "secret",
            "width": 1600,
            "height": 900,
            "fullscreen": false,
            "clipboard": true,
            "viewOnly": false,
            "sharedSession": true,
            "preferredEncoding": "tight",
            "proxyType": "http",
            "proxyHost": "proxy.test",
            "proxyPort": 8080
        }))
        .expect("desktop connect request should decode");

        assert_eq!(decoded.protocol, ConnectionProtocol::Vnc);
        assert_eq!(decoded.host, "10.0.0.9");
        assert_eq!(decoded.width, Some(1600));
        assert_eq!(decoded.preferred_encoding.as_deref(), Some("tight"));
        assert_eq!(decoded.proxy_type.as_deref(), Some("http"));
        assert_eq!(decoded.proxy_host.as_deref(), Some("proxy.test"));
        assert_eq!(decoded.proxy_port, Some(8080));
    }

    #[test]
    fn contract_open_session_request_from_terminal_sets_terminal_kind() {
        let request = OpenSessionRequest::from(TerminalConnectRequest {
            protocol: ConnectionProtocol::Mosh,
            host: "10.0.0.10".to_string(),
            port: 22,
            username: Some("demo".to_string()),
            ssh_auth_mode: Some(SshAuthMode::Password),
            password: Some("secret".to_string()),
            key_path: None,
            private_key: None,
            private_key_passphrase: None,
            keepalive_seconds: Some(20),
            initial_rows: Some(30),
            initial_cols: Some(100),
            terminal_encoding: Some("utf-8".to_string()),
            terminal_type: Some("xterm".to_string()),
            startup_command: None,
            ssh_strict_host_key: Some(false),
            mosh_ssh_port: Some(2222),
            mosh_predict_mode: Some("adaptive".to_string()),
            mosh_server_command: Some("mosh-server".to_string()),
            mosh_udp_port_range: Some("60000:61000".to_string()),
        });

        assert!(matches!(request.kind, OpenSessionKind::Terminal));
        assert_eq!(request.protocol, ConnectionProtocol::Mosh);
        assert_eq!(request.mosh_ssh_port, Some(2222));
        assert_eq!(request.width, None);
        assert_eq!(request.proxy_type, None);
    }

    #[test]
    fn contract_open_session_request_from_desktop_sets_desktop_kind() {
        let request = OpenSessionRequest::from(DesktopConnectRequest {
            protocol: ConnectionProtocol::Rdp,
            host: "10.0.0.11".to_string(),
            port: 3389,
            username: Some("admin".to_string()),
            password: Some("secret".to_string()),
            width: Some(1920),
            height: Some(1080),
            fullscreen: Some(true),
            clipboard: Some(true),
            local_drive_mapping: Some(false),
            smart_acceleration: Some(true),
            view_only: Some(false),
            shared_session: Some(true),
            preferred_encoding: None,
            color_level: None,
            compression_level: None,
            quality_level: None,
            cursor_mode: None,
            tls_mode: None,
            tls_server_name: None,
            vnc_auth_mode: None,
            vnc_encryption_policy: None,
            proxy_type: Some("http".to_string()),
            proxy_host: Some("proxy.test".to_string()),
            proxy_port: Some(9000),
            proxy_username: Some("proxy".to_string()),
            proxy_password: Some("pw".to_string()),
            transport_priority: Some("tcp".to_string()),
            quic_enabled: Some(false),
            nat_mode: Some("off".to_string()),
            stun_servers: None,
            turn_servers: None,
            relay_endpoint: None,
            relay_token: None,
        });

        assert!(matches!(request.kind, OpenSessionKind::Desktop));
        assert_eq!(request.protocol, ConnectionProtocol::Rdp);
        assert_eq!(request.width, Some(1920));
        assert_eq!(request.fullscreen, Some(true));
        assert_eq!(request.proxy_type.as_deref(), Some("http"));
        assert_eq!(request.mosh_ssh_port, None);
        assert_eq!(request.ssh_auth_mode, None);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDesktopPreferences {
    pub profile: Option<crate::protocols::shared::desktop::DesktopPerformanceProfile>,
    pub target_fps: Option<u16>,
}
