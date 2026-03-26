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
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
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
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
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
            proxy_type: value.proxy_type,
            proxy_host: value.proxy_host,
            proxy_port: value.proxy_port,
            proxy_username: value.proxy_username,
            proxy_password: value.proxy_password,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{OpenSessionKind, OpenSessionRequest, TerminalConnectRequest};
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
            proxy_type: None,
            proxy_host: None,
            proxy_port: None,
            proxy_username: None,
            proxy_password: None,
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
            proxy_type: None,
            proxy_host: None,
            proxy_port: None,
            proxy_username: None,
            proxy_password: None,
            ssh_strict_host_key: Some(false),
            mosh_ssh_port: Some(2222),
            mosh_predict_mode: Some("adaptive".to_string()),
            mosh_server_command: Some("mosh-server".to_string()),
            mosh_udp_port_range: Some("60000:61000".to_string()),
        });

        assert!(matches!(request.kind, OpenSessionKind::Terminal));
        assert_eq!(request.protocol, ConnectionProtocol::Mosh);
        assert_eq!(request.mosh_ssh_port, Some(2222));
        assert_eq!(request.proxy_type, None);
    }
}

