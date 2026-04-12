use serde::{Deserialize, Serialize};

use super::{
    create_default_vnc_config, ConnectionProtocol, LegacyLoginMode, SshAuthMode, VncConfigDto,
};

fn default_vnc_config() -> VncConfigDto {
    create_default_vnc_config()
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
    #[serde(default = "default_retry_jitter_ratio")]
    pub jitter_ratio: f64,
    #[serde(default = "default_route_probe_timeout_ms")]
    pub route_probe_timeout_ms: i64,
    #[serde(default = "default_route_health_window_ms")]
    pub route_health_window_ms: i64,
    pub transport_priority: String,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: String,
    pub turn_servers: String,
    pub relay_endpoint: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TunnelPolicy {
    pub enabled: bool,
    pub host: String,
    pub port: i64,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyProtocolExtension {
    #[serde(default = "default_legacy_login_mode")]
    pub legacy_login_mode: LegacyLoginMode,
}

impl Default for LegacyProtocolExtension {
    fn default() -> Self {
        Self {
            legacy_login_mode: default_legacy_login_mode(),
        }
    }
}

fn default_legacy_login_mode() -> LegacyLoginMode {
    LegacyLoginMode::Interactive
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RdpEndpointSettings {
    pub domain: String,
    pub admin_mode: bool,
    pub backup_targets: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RdpSecuritySettings {
    pub security_mode: String,
    pub legacy_rdp_security_enabled: bool,
    pub tls_validation: String,
}

impl Default for RdpSecuritySettings {
    fn default() -> Self {
        Self {
            security_mode: "autoSecure".to_string(),
            legacy_rdp_security_enabled: false,
            tls_validation: "systemOrTrustStore".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RdpDisplaySettings {
    pub resolution: String,
    pub fullscreen: bool,
    pub dynamic_resize: bool,
    pub color_depth: String,
}

impl Default for RdpDisplaySettings {
    fn default() -> Self {
        Self {
            resolution: "1920x1080".to_string(),
            fullscreen: false,
            dynamic_resize: true,
            color_depth: "32".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RdpGraphicsSettings {
    pub smart_acceleration: bool,
    pub target_fps: i64,
}

impl Default for RdpGraphicsSettings {
    fn default() -> Self {
        Self {
            smart_acceleration: true,
            target_fps: 30,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RdpChannelSettings {
    pub clipboard: bool,
    pub drive_redirect: bool,
    pub printer_redirect: bool,
    pub audio_out: String,
}

impl Default for RdpChannelSettings {
    fn default() -> Self {
        Self {
            clipboard: true,
            drive_redirect: false,
            printer_redirect: false,
            audio_out: "localPlayback".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RdpHighAvailabilitySettings {
    pub auto_reconnect: bool,
    pub connect_timeout_ms: i64,
    pub health_check_ms: i64,
}

impl Default for RdpHighAvailabilitySettings {
    fn default() -> Self {
        Self {
            auto_reconnect: true,
            connect_timeout_ms: 8000,
            health_check_ms: 5000,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RdpSettings {
    pub endpoint: RdpEndpointSettings,
    pub security: RdpSecuritySettings,
    pub display: RdpDisplaySettings,
    pub graphics: RdpGraphicsSettings,
    pub channels: RdpChannelSettings,
    pub high_availability: RdpHighAvailabilitySettings,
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
    Telnet(LegacyProtocolExtension),
    Rlogin(LegacyProtocolExtension),
    Serial(SerialProtocolExtension),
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
    #[serde(default)]
    pub tunnel: TunnelPolicy,
    #[serde(default)]
    pub extension: Option<ProtocolExtension>,
    #[serde(default)]
    pub rdp: Option<RdpSettings>,
    #[serde(default = "default_vnc_config")]
    pub vnc: VncConfigDto,
    pub created_at: i64,
    pub updated_at: i64,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        AuthPolicy, ConnectionProfileDto, EndpointProfile, MoshProtocolExtension, ProfileCommon,
        ProtocolExtension, RdpChannelSettings, RdpDisplaySettings, RdpEndpointSettings,
        RdpGraphicsSettings, RdpHighAvailabilitySettings, RdpSecuritySettings, RdpSettings,
        RetryPolicy, SecretRefs, SecurityPolicy, TerminalPolicy, TransportPolicy, TunnelPolicy,
    };
    use crate::types::{ConnectionProtocol, SshAuthMode};

    #[test]
    fn contract_connection_profile_vnc_serializes_stably() {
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
                    username: String::new(),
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
                jitter_ratio: 0.15,
                route_probe_timeout_ms: 2000,
                route_health_window_ms: 15000,
                transport_priority: "tcp".to_string(),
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
            tunnel: TunnelPolicy {
                enabled: false,
                host: String::new(),
                port: 22,
            },
            extension: None,
            rdp: None,
            vnc: super::create_default_vnc_config(),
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
        assert_eq!(encoded["vnc"]["params"]["ColorLevel"], json!("rgb565"));
        assert_eq!(encoded["vnc"]["params"]["Scaling"], json!("FitAutoAspect"));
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
                "transportPriority": "tcp",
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
            "vnc": {
                "params": {
                    "ColorLevel": "rgb222"
                },
                "secretRefs": {}
            },
            "createdAt": 11,
            "updatedAt": 22
        });

        let decoded: ConnectionProfileDto =
            serde_json::from_value(raw).expect("mosh profile should decode");

        assert_eq!(decoded.profile_id, "profile-2");
        assert_eq!(decoded.protocol, ConnectionProtocol::Mosh);
        match decoded.extension {
            Some(ProtocolExtension::Mosh(MoshProtocolExtension {
                ssh_port,
                predict_mode,
                server_command,
                ..
            })) => {
                assert_eq!(ssh_port, 2222);
                assert_eq!(predict_mode, "adaptive");
                assert_eq!(server_command, "mosh-server");
            }
            other => panic!("expected mosh extension, got {other:?}"),
        }
        assert_eq!(
            decoded
                .vnc
                .params
                .get("ColorLevel")
                .and_then(serde_json::Value::as_str),
            Some("rgb222")
        );
    }

    #[test]
    fn contract_connection_profile_rdp_serializes_nested_rdp_settings() {
        let profile = ConnectionProfileDto {
            profile_id: "profile-rdp".to_string(),
            node_id: "node-rdp".to_string(),
            name: "RDP Profile".to_string(),
            parent_id: None,
            protocol: ConnectionProtocol::Rdp,
            common: ProfileCommon {
                endpoint: EndpointProfile {
                    host: "10.0.0.20".to_string(),
                    port: 3389,
                    username: "Administrator".to_string(),
                },
                remark: String::new(),
            },
            transport: TransportPolicy {
                proxy_type: "http".to_string(),
                proxy_host: "proxy.example.test".to_string(),
                proxy_port: 8080,
                proxy_username: "svc".to_string(),
                keepalive_seconds: 30,
                retry: RetryPolicy {
                    max_attempts: 3,
                    backoff_base_ms: 500,
                    backoff_max_ms: 5000,
                },
                jitter_ratio: 0.15,
                route_probe_timeout_ms: 2000,
                route_health_window_ms: 15000,
                transport_priority: "tcp".to_string(),
                quic_enabled: false,
                nat_mode: "off".to_string(),
                stun_servers: String::new(),
                turn_servers: String::new(),
                relay_endpoint: String::new(),
            },
            security: SecurityPolicy {
                strict_remote_identity: true,
                tls_mode: "require".to_string(),
                tls_server_name: "rdp.example.test".to_string(),
            },
            terminal: TerminalPolicy {
                terminal_encoding: "utf-8".to_string(),
                terminal_type: "xterm-256color".to_string(),
                startup_command: String::new(),
            },
            auth: AuthPolicy {
                auth_mode: SshAuthMode::Password,
                password_secret_ref: Some("secret-rdp-password".to_string()),
                private_key_secret_ref: None,
                private_key_passphrase_secret_ref: None,
            },
            secret_refs: SecretRefs {
                proxy_password_secret_ref: Some("secret-rdp-proxy".to_string()),
                relay_token_secret_ref: None,
            },
            tunnel: TunnelPolicy {
                enabled: false,
                host: String::new(),
                port: 22,
            },
            extension: None,
            rdp: Some(RdpSettings {
                endpoint: RdpEndpointSettings {
                    domain: "LAB".to_string(),
                    admin_mode: true,
                    backup_targets: "10.0.0.21:3389".to_string(),
                },
                security: RdpSecuritySettings {
                    security_mode: "autoSecure".to_string(),
                    legacy_rdp_security_enabled: false,
                    tls_validation: "systemOrTrustStore".to_string(),
                },
                display: RdpDisplaySettings {
                    resolution: "1920x1080".to_string(),
                    fullscreen: false,
                    dynamic_resize: true,
                    color_depth: "32".to_string(),
                },
                graphics: RdpGraphicsSettings {
                    smart_acceleration: true,
                    target_fps: 30,
                },
                channels: RdpChannelSettings {
                    clipboard: true,
                    drive_redirect: false,
                    printer_redirect: false,
                    audio_out: "localPlayback".to_string(),
                },
                high_availability: RdpHighAvailabilitySettings {
                    auto_reconnect: true,
                    connect_timeout_ms: 8000,
                    health_check_ms: 5000,
                },
            }),
            vnc: super::create_default_vnc_config(),
            created_at: 10,
            updated_at: 20,
        };

        let encoded = serde_json::to_value(profile).expect("rdp profile should encode");

        assert_eq!(encoded["protocol"], json!("rdp"));
        assert_eq!(encoded["rdp"]["endpoint"]["domain"], json!("LAB"));
        assert_eq!(
            encoded["rdp"]["security"]["tlsValidation"],
            json!("systemOrTrustStore")
        );
        assert_eq!(
            encoded["rdp"]["channels"]["audioOut"],
            json!("localPlayback")
        );
        assert_eq!(
            encoded["rdp"]["highAvailability"]["connectTimeoutMs"],
            json!(8000)
        );
    }
}
