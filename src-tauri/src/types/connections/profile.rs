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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        AuthPolicy, ConnectionProfileDto, EndpointProfile, ProfileCommon, ProtocolExtension,
        RetryPolicy, SecretRefs, SecurityPolicy, TerminalPolicy, TransportPolicy,
        VncProtocolExtension,
    };
    use crate::types::{ConnectionProtocol, SshAuthMode, VncAdvancedOptionDto};

    #[test]
    fn contract_connection_profile_vnc_extension_serializes_stably() {
        let mut advanced_options = std::collections::BTreeMap::new();
        advanced_options.insert(
            "compressLevel".to_string(),
            VncAdvancedOptionDto {
                value: json!(6),
                use_app_preference: true,
            },
        );

        let profile = ConnectionProfileDto {
            profile_id: "profile-1".to_string(),
            node_id: "node-1".to_string(),
            name: "VNC Profile".to_string(),
            parent_id: Some("folder-1".to_string()),
            protocol: ConnectionProtocol::Vnc,
            common: ProfileCommon {
                endpoint: EndpointProfile {
                    host: "10.0.0.5".to_string(),
                    port: 5900,
                    username: "demo".to_string(),
                },
                remark: "lab".to_string(),
            },
            transport: TransportPolicy {
                proxy_type: "none".to_string(),
                proxy_host: String::new(),
                proxy_port: 1080,
                proxy_username: String::new(),
                keepalive_seconds: 30,
                retry: RetryPolicy {
                    max_attempts: 3,
                    backoff_base_ms: 500,
                    backoff_max_ms: 5000,
                },
                transport_priority: "tcp,quic,relay".to_string(),
                quic_enabled: false,
                nat_mode: "off".to_string(),
                stun_servers: String::new(),
                turn_servers: String::new(),
                relay_endpoint: String::new(),
            },
            security: SecurityPolicy {
                strict_remote_identity: false,
                tls_mode: "auto".to_string(),
                tls_server_name: "vnc.example.test".to_string(),
            },
            terminal: TerminalPolicy {
                terminal_encoding: "utf-8".to_string(),
                terminal_type: "xterm-256color".to_string(),
                startup_command: String::new(),
            },
            auth: AuthPolicy {
                auth_mode: SshAuthMode::Password,
                password_secret_ref: Some("secret-password".to_string()),
                private_key_secret_ref: None,
                private_key_passphrase_secret_ref: None,
            },
            secret_refs: SecretRefs {
                proxy_password_secret_ref: None,
                relay_token_secret_ref: None,
            },
            extension: ProtocolExtension::Vnc(VncProtocolExtension {
                schema_version: 2,
                labels: vec!["lab".to_string(), "shared".to_string()],
                view_only: false,
                shared_session: true,
                fullscreen: false,
                map_clipboard: true,
                picture_quality: "auto".to_string(),
                scaling_mode: "fit".to_string(),
                preserve_aspect_ratio: true,
                key_passthrough: true,
                preferred_encoding: "tight".to_string(),
                color_level: "full".to_string(),
                compression_level: 6,
                quality_level: 6,
                cursor_mode: "remote".to_string(),
                auth_mode: "auto".to_string(),
                encryption_policy: "serverChoice".to_string(),
                tls_server_name: "vnc.example.test".to_string(),
                advanced_options,
            }),
            created_at: 100,
            updated_at: 200,
        };

        let encoded = serde_json::to_value(profile).expect("profile should encode");

        assert_eq!(encoded["profileId"], json!("profile-1"));
        assert_eq!(encoded["protocol"], json!("vnc"));
        assert_eq!(encoded["common"]["endpoint"]["host"], json!("10.0.0.5"));
        assert_eq!(encoded["transport"]["retry"]["maxAttempts"], json!(3));
        assert_eq!(
            encoded["auth"]["passwordSecretRef"],
            json!("secret-password")
        );
        assert_eq!(encoded["extension"]["protocol"], json!("vnc"));
        assert_eq!(encoded["extension"]["schemaVersion"], json!(2));
        assert_eq!(
            encoded["extension"]["advancedOptions"]["compressLevel"]["useAppPreference"],
            json!(true)
        );
    }

    #[test]
    fn contract_connection_profile_mosh_extension_deserializes_stably() {
        let raw = json!({
            "profileId": "profile-2",
            "nodeId": "node-2",
            "name": "MOSH Profile",
            "parentId": null,
            "protocol": "mosh",
            "common": {
                "endpoint": {
                    "host": "10.0.0.9",
                    "port": 22,
                    "username": "ubuntu"
                },
                "remark": ""
            },
            "transport": {
                "proxyType": "none",
                "proxyHost": "",
                "proxyPort": 1080,
                "proxyUsername": "",
                "keepaliveSeconds": 30,
                "retry": {
                    "maxAttempts": 3,
                    "backoffBaseMs": 500,
                    "backoffMaxMs": 5000
                },
                "transportPriority": "tcp,quic,relay",
                "quicEnabled": false,
                "natMode": "off",
                "stunServers": "",
                "turnServers": "",
                "relayEndpoint": ""
            },
            "security": {
                "strictRemoteIdentity": true,
                "tlsMode": "auto",
                "tlsServerName": ""
            },
            "terminal": {
                "terminalEncoding": "utf-8",
                "terminalType": "xterm-256color",
                "startupCommand": ""
            },
            "auth": {
                "authMode": "privateKey",
                "passwordSecretRef": null,
                "privateKeySecretRef": "secret-key",
                "privateKeyPassphraseSecretRef": null
            },
            "secretRefs": {
                "proxyPasswordSecretRef": null,
                "relayTokenSecretRef": null
            },
            "extension": {
                "protocol": "mosh",
                "sshPort": 2222,
                "predictMode": "adaptive",
                "serverCommand": "mosh-server",
                "udpPortRange": "60000:61000"
            },
            "createdAt": 11,
            "updatedAt": 22
        });

        let decoded: ConnectionProfileDto =
            serde_json::from_value(raw).expect("mosh profile should decode");

        assert_eq!(decoded.profile_id, "profile-2");
        assert_eq!(decoded.protocol, ConnectionProtocol::Mosh);
        match decoded.extension {
            ProtocolExtension::Mosh(extension) => {
                assert_eq!(extension.ssh_port, 2222);
                assert_eq!(extension.predict_mode, "adaptive");
                assert_eq!(extension.server_command, "mosh-server");
            }
            other => panic!("expected mosh extension, got {other:?}"),
        }
    }
}
