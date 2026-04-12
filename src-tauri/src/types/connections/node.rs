use serde::{Deserialize, Serialize};

use super::{
    create_default_vnc_config, ConnectionNodeKind, ConnectionProtocol, LegacyLoginMode,
    SshAuthMode, VncConfigDto,
};

fn default_transport_priority() -> String {
    "tcp".to_string()
}

fn default_nat_mode() -> String {
    "off".to_string()
}

fn default_vnc_config() -> VncConfigDto {
    create_default_vnc_config()
}

fn default_retry_max_attempts() -> i64 {
    3
}

fn default_retry_backoff_base_ms() -> i64 {
    500
}

fn default_retry_backoff_max_ms() -> i64 {
    5000
}

fn default_retry_jitter_ratio() -> f64 {
    0.15
}

fn default_route_probe_timeout_ms() -> i64 {
    2000
}

fn default_route_health_window_ms() -> i64 {
    15000
}

fn default_rdp_target_fps() -> i64 {
    30
}

fn default_rdp_connect_timeout_ms() -> i64 {
    8000
}

fn default_rdp_health_check_ms() -> i64 {
    5000
}

fn default_rdp_tls_validation() -> String {
    "systemOrTrustStore".to_string()
}

fn default_legacy_login_mode() -> LegacyLoginMode {
    LegacyLoginMode::Interactive
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConnectionFolderNodeDto {
    pub id: String,
    pub kind: ConnectionNodeKind,
    pub parent_id: Option<String>,
    pub name: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfigDraftDto {
    pub name: String,
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: i64,
    pub remark: String,
    pub ssh_auth_mode: SshAuthMode,
    pub username: String,
    pub password: String,
    pub private_key: String,
    #[serde(default)]
    pub private_key_passphrase: String,
    pub terminal_encoding: String,
    pub terminal_type: String,
    pub startup_command: String,
    pub proxy_type: String,
    pub proxy_host: String,
    pub proxy_port: i64,
    pub proxy_username: String,
    pub proxy_password: String,
    #[serde(default = "default_retry_max_attempts")]
    pub retry_max_attempts: i64,
    #[serde(default = "default_retry_backoff_base_ms")]
    pub retry_backoff_base_ms: i64,
    #[serde(default = "default_retry_backoff_max_ms")]
    pub retry_backoff_max_ms: i64,
    #[serde(default = "default_retry_jitter_ratio")]
    pub retry_jitter_ratio: f64,
    #[serde(default = "default_route_probe_timeout_ms")]
    pub route_probe_timeout_ms: i64,
    #[serde(default = "default_route_health_window_ms")]
    pub route_health_window_ms: i64,
    pub tunnel_enabled: bool,
    pub tunnel_host: String,
    pub tunnel_port: i64,
    pub rdp_resolution: String,
    pub rdp_fullscreen: bool,
    pub rdp_map_clipboard: bool,
    pub rdp_local_drives: bool,
    pub rdp_smart_acceleration: bool,
    pub ssh_agent_forward: bool,
    pub ssh_compression: bool,
    pub ssh_strict_host_key: bool,
    pub ssh_x11_forward: bool,
    pub ssh_keepalive_seconds: i64,
    pub mosh_ssh_port: i64,
    pub mosh_predict_mode: String,
    pub mosh_server_command: String,
    pub mosh_udp_port_range: String,
    #[serde(default = "default_legacy_login_mode")]
    pub legacy_login_mode: LegacyLoginMode,
    pub serial_data_bits: i64,
    pub serial_stop_bits: String,
    pub serial_parity: String,
    pub serial_flow_control: String,
    pub serial_local_echo: bool,
    pub serial_rts_on_connect: bool,
    pub serial_dtr_on_connect: bool,
    pub rdp_domain: String,
    pub rdp_color_depth: String,
    pub rdp_audio_mode: String,
    pub rdp_admin_mode: bool,
    #[serde(default)]
    pub rdp_dynamic_resize: bool,
    #[serde(default)]
    pub rdp_printer_redirect: bool,
    #[serde(default = "default_rdp_target_fps")]
    pub rdp_target_fps: i64,
    #[serde(default)]
    pub rdp_backup_targets: String,
    #[serde(default)]
    pub rdp_auto_reconnect: bool,
    #[serde(default = "default_rdp_connect_timeout_ms")]
    pub rdp_connect_timeout_ms: i64,
    #[serde(default = "default_rdp_health_check_ms")]
    pub rdp_health_check_ms: i64,
    #[serde(default)]
    pub rdp_legacy_security_enabled: bool,
    #[serde(default = "default_rdp_tls_validation")]
    pub rdp_tls_validation: String,
    #[serde(default = "default_vnc_config")]
    pub vnc: VncConfigDto,
    #[serde(default = "default_transport_priority")]
    pub transport_priority: String,
    #[serde(default)]
    pub quic_enabled: bool,
    #[serde(default = "default_nat_mode")]
    pub nat_mode: String,
    #[serde(default)]
    pub stun_servers: String,
    #[serde(default)]
    pub turn_servers: String,
    #[serde(default)]
    pub relay_endpoint: String,
    #[serde(default)]
    pub relay_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfigNodeDto {
    pub id: String,
    pub kind: ConnectionNodeKind,
    pub parent_id: Option<String>,
    pub name: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: i64,
    pub remark: String,
    pub username: String,
    pub password: String,
    pub private_key: String,
    #[serde(default)]
    pub private_key_passphrase: String,
    pub terminal_encoding: String,
    pub terminal_type: String,
    pub startup_command: String,
    pub proxy_type: String,
    pub proxy_host: String,
    pub proxy_port: i64,
    pub proxy_username: String,
    pub proxy_password: String,
    #[serde(default = "default_retry_max_attempts")]
    pub retry_max_attempts: i64,
    #[serde(default = "default_retry_backoff_base_ms")]
    pub retry_backoff_base_ms: i64,
    #[serde(default = "default_retry_backoff_max_ms")]
    pub retry_backoff_max_ms: i64,
    #[serde(default = "default_retry_jitter_ratio")]
    pub retry_jitter_ratio: f64,
    #[serde(default = "default_route_probe_timeout_ms")]
    pub route_probe_timeout_ms: i64,
    #[serde(default = "default_route_health_window_ms")]
    pub route_health_window_ms: i64,
    pub tunnel_enabled: bool,
    pub tunnel_host: String,
    pub tunnel_port: i64,
    pub rdp_resolution: String,
    pub rdp_fullscreen: bool,
    pub rdp_map_clipboard: bool,
    pub rdp_local_drives: bool,
    pub rdp_smart_acceleration: bool,
    pub ssh_auth_mode: SshAuthMode,
    pub ssh_agent_forward: bool,
    pub ssh_compression: bool,
    pub ssh_strict_host_key: bool,
    pub ssh_x11_forward: bool,
    pub ssh_keepalive_seconds: i64,
    pub mosh_ssh_port: i64,
    pub mosh_predict_mode: String,
    pub mosh_server_command: String,
    pub mosh_udp_port_range: String,
    #[serde(default = "default_legacy_login_mode")]
    pub legacy_login_mode: LegacyLoginMode,
    pub serial_data_bits: i64,
    pub serial_stop_bits: String,
    pub serial_parity: String,
    pub serial_flow_control: String,
    pub serial_local_echo: bool,
    pub serial_rts_on_connect: bool,
    pub serial_dtr_on_connect: bool,
    pub rdp_domain: String,
    pub rdp_color_depth: String,
    pub rdp_audio_mode: String,
    pub rdp_admin_mode: bool,
    #[serde(default)]
    pub rdp_dynamic_resize: bool,
    #[serde(default)]
    pub rdp_printer_redirect: bool,
    #[serde(default = "default_rdp_target_fps")]
    pub rdp_target_fps: i64,
    #[serde(default)]
    pub rdp_backup_targets: String,
    #[serde(default)]
    pub rdp_auto_reconnect: bool,
    #[serde(default = "default_rdp_connect_timeout_ms")]
    pub rdp_connect_timeout_ms: i64,
    #[serde(default = "default_rdp_health_check_ms")]
    pub rdp_health_check_ms: i64,
    #[serde(default)]
    pub rdp_legacy_security_enabled: bool,
    #[serde(default = "default_rdp_tls_validation")]
    pub rdp_tls_validation: String,
    #[serde(default = "default_vnc_config")]
    pub vnc: VncConfigDto,
    #[serde(default = "default_transport_priority")]
    pub transport_priority: String,
    #[serde(default)]
    pub quic_enabled: bool,
    #[serde(default = "default_nat_mode")]
    pub nat_mode: String,
    #[serde(default)]
    pub stun_servers: String,
    #[serde(default)]
    pub turn_servers: String,
    #[serde(default)]
    pub relay_endpoint: String,
    #[serde(default)]
    pub relay_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ConnectionNodeDto {
    Folder(ConnectionFolderNodeDto),
    Config(ConnectionConfigNodeDto),
}

#[cfg(test)]
mod tests {
    use super::{ConnectionNodeDto, ConnectionProtocol};

    #[test]
    fn config_node_payload_deserializes_as_config_variant() {
        let payload = r#"{
            "id": "node-1",
            "kind": "config",
            "parentId": null,
            "name": "server-a",
            "createdAt": 1,
            "updatedAt": 2,
            "protocol": "ssh",
            "host": "10.0.0.8",
            "port": 22,
            "remark": "",
            "username": "ubuntu",
            "password": "",
            "privateKey": "",
            "privateKeyPassphrase": "",
            "terminalEncoding": "utf-8",
            "terminalType": "xterm-256color",
            "startupCommand": "",
            "proxyType": "none",
            "proxyHost": "",
            "proxyPort": 1080,
            "proxyUsername": "",
            "proxyPassword": "",
            "tunnelEnabled": false,
            "tunnelHost": "",
            "tunnelPort": 22,
            "rdpResolution": "1920x1080",
            "rdpFullscreen": false,
            "rdpMapClipboard": true,
            "rdpLocalDrives": false,
            "rdpSmartAcceleration": true,
            "sshAuthMode": "password",
            "sshAgentForward": false,
            "sshCompression": false,
            "sshStrictHostKey": false,
            "sshX11Forward": false,
            "sshKeepaliveSeconds": 30,
            "moshSshPort": 22,
            "moshPredictMode": "adaptive",
            "moshServerCommand": "",
            "moshUdpPortRange": "",
            "legacyLoginMode": "interactive",
            "serialDataBits": 8,
            "serialStopBits": "1",
            "serialParity": "none",
            "serialFlowControl": "none",
            "serialLocalEcho": false,
            "serialRtsOnConnect": true,
            "serialDtrOnConnect": true,
            "rdpDomain": "",
            "rdpColorDepth": "32",
            "rdpAudioMode": "redirect",
            "rdpAdminMode": false,
            "vnc": {
              "params": {
                "ColorLevel": "rgb222",
                "PreferredEncoding": "ZRLE2"
              },
              "secretRefs": {}
            },
            "transportPriority": "tcp",
            "quicEnabled": false,
            "natMode": "off",
            "stunServers": "",
            "turnServers": "",
            "relayEndpoint": "",
            "relayToken": ""
        }"#;

        let node: ConnectionNodeDto = serde_json::from_str(payload).expect("config node json");
        match node {
            ConnectionNodeDto::Config(config) => {
                assert_eq!(config.protocol, ConnectionProtocol::Ssh);
                assert_eq!(config.host, "10.0.0.8");
                assert_eq!(config.username, "ubuntu");
                assert_eq!(
                    config
                        .vnc
                        .params
                        .get("ColorLevel")
                        .and_then(serde_json::Value::as_str),
                    Some("rgb222")
                );
            }
            ConnectionNodeDto::Folder(_) => panic!("config payload decoded as folder variant"),
        }
    }
}
