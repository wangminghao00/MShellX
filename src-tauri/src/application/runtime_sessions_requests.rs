use serde::{Deserialize, Serialize};

use crate::types::{ConnectionProtocol, LegacyLoginMode, SshAuthMode};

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
    pub port: u32,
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
    pub legacy_login_mode: Option<LegacyLoginMode>,
    pub serial_data_bits: Option<u8>,
    pub serial_baud_rate: Option<u32>,
    pub serial_stop_bits: Option<String>,
    pub serial_parity: Option<String>,
    pub serial_flow_control: Option<String>,
    pub serial_local_echo: Option<bool>,
    pub serial_rts_on_connect: Option<bool>,
    pub serial_dtr_on_connect: Option<bool>,
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{OpenSessionKind, OpenSessionRequest};
    use crate::types::{ConnectionProtocol, SshAuthMode};

    #[test]
    fn contract_open_session_request_serializes_terminal_kind() {
        let request = OpenSessionRequest {
            kind: OpenSessionKind::Terminal,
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
            mosh_ssh_port: None,
            mosh_predict_mode: None,
            mosh_server_command: None,
            mosh_udp_port_range: None,
            legacy_login_mode: None,
            serial_data_bits: None,
            serial_baud_rate: None,
            serial_stop_bits: None,
            serial_parity: None,
            serial_flow_control: None,
            serial_local_echo: None,
            serial_rts_on_connect: None,
            serial_dtr_on_connect: None,
            ssh_strict_host_key: Some(true),
        };

        let encoded = serde_json::to_value(request).expect("open session request should encode");

        assert_eq!(encoded["kind"], json!("terminal"));
        assert_eq!(encoded["protocol"], json!("ssh"));
        assert_eq!(encoded["host"], json!("10.0.0.8"));
        assert_eq!(encoded["sshAuthMode"], json!("privateKey"));
        assert_eq!(encoded["keyPath"], json!("C:/keys/id_ed25519"));
        assert_eq!(encoded["startupCommand"], json!("htop"));
    }

    #[test]
    fn contract_open_session_request_deserializes_terminal_kind() {
        let request: OpenSessionRequest = serde_json::from_value(json!({
            "kind": "terminal",
            "protocol": "mosh",
            "host": "10.0.0.10",
            "port": 22,
            "username": "demo",
            "sshAuthMode": "password",
            "password": "secret",
            "keepaliveSeconds": 20,
            "initialRows": 30,
            "initialCols": 100,
            "terminalEncoding": "utf-8",
            "terminalType": "xterm",
            "sshStrictHostKey": false,
            "moshSshPort": 2222,
            "moshPredictMode": "adaptive",
            "moshServerCommand": "mosh-server",
            "moshUdpPortRange": "60000:61000",
            "legacyLoginMode": "interactive",
            "serialDataBits": 8,
            "serialBaudRate": 115200,
            "serialStopBits": "1",
            "serialParity": "none",
            "serialFlowControl": "none",
            "serialLocalEcho": false,
            "serialRtsOnConnect": true,
            "serialDtrOnConnect": true
        }))
        .expect("open session request should decode");

        assert!(matches!(request.kind, OpenSessionKind::Terminal));
        assert_eq!(request.protocol, ConnectionProtocol::Mosh);
        assert_eq!(request.mosh_ssh_port, Some(2222));
        assert_eq!(request.serial_baud_rate, Some(115200));
        assert_eq!(request.proxy_type, None);
    }

    #[test]
    fn contract_open_session_request_allows_serial_baud_rate_in_port_field() {
        let request: OpenSessionRequest = serde_json::from_value(json!({
            "kind": "terminal",
            "protocol": "serial",
            "host": "COM3",
            "port": 115200
        }))
        .expect("serial request should decode when port carries baud rate");

        assert_eq!(request.port, 115200);
    }
}
