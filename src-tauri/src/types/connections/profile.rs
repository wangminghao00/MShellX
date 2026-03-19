use serde::{Deserialize, Serialize};

use super::{ConnectionProtocol, SshAuthMode, VncAdvancedOptionsDto};

fn default_vnc_schema_version() -> i64 {
    2
}

fn default_vnc_picture_quality() -> String {
    "auto".to_string()
}

fn default_vnc_scaling_mode() -> String {
    "fit".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EndpointProfile {
    pub host: String,
    pub port: i64,
    pub username: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileCommon {
    pub endpoint: EndpointProfile,
    pub remark: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetryPolicy {
    pub max_attempts: i64,
    pub backoff_base_ms: i64,
    pub backoff_max_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportPolicy {
    pub proxy_type: String,
    pub proxy_host: String,
    pub proxy_port: i64,
    pub proxy_username: String,
    pub keepalive_seconds: i64,
    pub retry: RetryPolicy,
    pub transport_priority: String,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: String,
    pub turn_servers: String,
    pub relay_endpoint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityPolicy {
    pub strict_remote_identity: bool,
    pub tls_mode: String,
    pub tls_server_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalPolicy {
    pub terminal_encoding: String,
    pub terminal_type: String,
    pub startup_command: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthPolicy {
    pub auth_mode: SshAuthMode,
    pub password_secret_ref: Option<String>,
    pub private_key_secret_ref: Option<String>,
    pub private_key_passphrase_secret_ref: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretRefs {
    pub proxy_password_secret_ref: Option<String>,
    pub relay_token_secret_ref: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SshProtocolExtension {
    pub agent_forward: bool,
    pub compression: bool,
    pub x11_forward: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MoshProtocolExtension {
    pub ssh_port: i64,
    pub predict_mode: String,
    pub server_command: String,
    pub udp_port_range: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SerialProtocolExtension {
    pub data_bits: i64,
    pub stop_bits: String,
    pub parity: String,
    pub flow_control: String,
    pub local_echo: bool,
    pub rts_on_connect: bool,
    pub dtr_on_connect: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RdpProtocolExtension {
    pub resolution: String,
    pub fullscreen: bool,
    pub map_clipboard: bool,
    pub local_drives: bool,
    pub smart_acceleration: bool,
    pub domain: String,
    pub color_depth: String,
    pub audio_mode: String,
    pub admin_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VncProtocolExtension {
    #[serde(default = "default_vnc_schema_version")]
    pub schema_version: i64,
    #[serde(default)]
    pub labels: Vec<String>,
    pub view_only: bool,
    pub shared_session: bool,
    pub fullscreen: bool,
    pub map_clipboard: bool,
    #[serde(default = "default_vnc_picture_quality")]
    pub picture_quality: String,
    #[serde(default = "default_vnc_scaling_mode")]
    pub scaling_mode: String,
    #[serde(default = "default_true")]
    pub preserve_aspect_ratio: bool,
    #[serde(default = "default_true")]
    pub key_passthrough: bool,
    pub preferred_encoding: String,
    pub color_level: String,
    pub compression_level: i64,
    pub quality_level: i64,
    pub cursor_mode: String,
    #[serde(default)]
    pub auth_mode: String,
    #[serde(default)]
    pub encryption_policy: String,
    #[serde(default)]
    pub tls_server_name: String,
    #[serde(default)]
    pub advanced_options: VncAdvancedOptionsDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "protocol",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum ProtocolExtension {
    Ssh(SshProtocolExtension),
    Mosh(MoshProtocolExtension),
    Telnet,
    Rlogin,
    Serial(SerialProtocolExtension),
    Rdp(RdpProtocolExtension),
    Vnc(VncProtocolExtension),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionProfileDto {
    pub profile_id: String,
    pub node_id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub protocol: ConnectionProtocol,
    pub common: ProfileCommon,
    pub transport: TransportPolicy,
    pub security: SecurityPolicy,
    pub terminal: TerminalPolicy,
    pub auth: AuthPolicy,
    pub secret_refs: SecretRefs,
    pub extension: ProtocolExtension,
    pub created_at: i64,
    pub updated_at: i64,
}
