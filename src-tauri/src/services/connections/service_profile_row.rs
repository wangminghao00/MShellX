use crate::types::ProtocolExtension;
use crate::types::{
    normalize_vnc_config, AuthPolicy, ConnectionProfileDto, ConnectionProtocol, EndpointProfile,
    LegacyLoginMode, LegacyProtocolExtension, MoshProtocolExtension, ProfileCommon,
    RdpChannelSettings, RdpDisplaySettings, RdpEndpointSettings, RdpGraphicsSettings,
    RdpHighAvailabilitySettings, RdpSecuritySettings, RdpSettings, RetryPolicy, SecretRefs,
    SecurityPolicy, SerialProtocolExtension, SshProtocolExtension, TerminalPolicy, TransportPolicy,
    TunnelPolicy, VncConfigDto,
};

pub(super) fn map_profile_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ConnectionProfileDto> {
    let protocol = protocol_from_str(row.get::<_, String>(4)?.as_str())?;
    let extension = match protocol {
        ConnectionProtocol::Ssh => Some(ProtocolExtension::Ssh(SshProtocolExtension {
            agent_forward: int_to_bool(row.get::<_, i64>(37)?),
            compression: int_to_bool(row.get::<_, i64>(38)?),
            x11_forward: int_to_bool(row.get::<_, i64>(39)?),
        })),
        ConnectionProtocol::Mosh => Some(ProtocolExtension::Mosh(MoshProtocolExtension {
            ssh_port: row.get(40)?,
            predict_mode: row.get(41)?,
            server_command: row.get(42)?,
            udp_port_range: row.get(43)?,
        })),
        ConnectionProtocol::Telnet => Some(ProtocolExtension::Telnet(LegacyProtocolExtension {
            legacy_login_mode: legacy_login_mode_from_str(row.get::<_, String>(44)?.as_str())?,
        })),
        ConnectionProtocol::Rlogin => Some(ProtocolExtension::Rlogin(LegacyProtocolExtension {
            legacy_login_mode: legacy_login_mode_from_str(row.get::<_, String>(44)?.as_str())?,
        })),
        ConnectionProtocol::Serial => Some(ProtocolExtension::Serial(SerialProtocolExtension {
            data_bits: row.get(45)?,
            stop_bits: row.get(46)?,
            parity: row.get(47)?,
            flow_control: row.get(48)?,
            local_echo: int_to_bool(row.get::<_, i64>(49)?),
            rts_on_connect: int_to_bool(row.get::<_, i64>(50)?),
            dtr_on_connect: int_to_bool(row.get::<_, i64>(51)?),
        })),
        ConnectionProtocol::Rdp => None,
        ConnectionProtocol::Vnc => None,
    };

    Ok(ConnectionProfileDto {
        profile_id: row.get(0)?,
        node_id: row.get(1)?,
        name: row.get(2)?,
        parent_id: row.get(3)?,
        protocol,
        common: ProfileCommon {
            endpoint: EndpointProfile {
                host: row.get(7)?,
                port: row.get(8)?,
                username: row.get(9)?,
            },
            remark: row.get(10)?,
        },
        transport: TransportPolicy {
            proxy_type: row.get(11)?,
            proxy_host: row.get(12)?,
            proxy_port: row.get(13)?,
            proxy_username: row.get(14)?,
            keepalive_seconds: row.get(15)?,
            retry: RetryPolicy {
                max_attempts: row.get(16)?,
                backoff_base_ms: row.get(17)?,
                backoff_max_ms: row.get(18)?,
            },
            jitter_ratio: row.get(73)?,
            route_probe_timeout_ms: row.get(74)?,
            route_health_window_ms: row.get(75)?,
            transport_priority: row.get(19)?,
            quic_enabled: int_to_bool(row.get::<_, i64>(20)?),
            nat_mode: row.get(21)?,
            stun_servers: row.get(22)?,
            turn_servers: row.get(23)?,
            relay_endpoint: row.get(24)?,
        },
        security: SecurityPolicy {
            strict_remote_identity: int_to_bool(row.get::<_, i64>(27)?),
            tls_mode: row.get(28)?,
            tls_server_name: row.get(29)?,
        },
        terminal: TerminalPolicy {
            terminal_encoding: row.get(30)?,
            terminal_type: row.get(31)?,
            startup_command: row.get(32)?,
        },
        auth: AuthPolicy {
            auth_mode: ssh_auth_mode_from_str(row.get::<_, String>(33)?.as_str())?,
            password_secret_ref: optional_secret_ref(row.get::<_, String>(34)?),
            private_key_secret_ref: optional_secret_ref(row.get::<_, String>(35)?),
            private_key_passphrase_secret_ref: optional_secret_ref(row.get::<_, String>(36)?),
        },
        secret_refs: SecretRefs {
            proxy_password_secret_ref: optional_secret_ref(row.get::<_, String>(25)?),
            relay_token_secret_ref: optional_secret_ref(row.get::<_, String>(26)?),
        },
        tunnel: TunnelPolicy {
            enabled: int_to_bool(row.get::<_, i64>(76)?),
            host: row.get(77)?,
            port: row.get(78)?,
        },
        extension,
        rdp: if matches!(protocol, ConnectionProtocol::Rdp) {
            Some(RdpSettings {
                endpoint: RdpEndpointSettings {
                    domain: row.get(52)?,
                    admin_mode: int_to_bool(row.get::<_, i64>(53)?),
                    backup_targets: row.get(54)?,
                },
                security: RdpSecuritySettings {
                    security_mode: row.get(55)?,
                    legacy_rdp_security_enabled: int_to_bool(row.get::<_, i64>(56)?),
                    tls_validation: row.get(57)?,
                },
                display: RdpDisplaySettings {
                    resolution: row.get(58)?,
                    fullscreen: int_to_bool(row.get::<_, i64>(59)?),
                    dynamic_resize: int_to_bool(row.get::<_, i64>(60)?),
                    color_depth: row.get(61)?,
                },
                graphics: RdpGraphicsSettings {
                    smart_acceleration: int_to_bool(row.get::<_, i64>(62)?),
                    target_fps: row.get(63)?,
                },
                channels: RdpChannelSettings {
                    clipboard: int_to_bool(row.get::<_, i64>(64)?),
                    drive_redirect: int_to_bool(row.get::<_, i64>(65)?),
                    printer_redirect: int_to_bool(row.get::<_, i64>(66)?),
                    audio_out: row.get(67)?,
                },
                high_availability: RdpHighAvailabilitySettings {
                    auto_reconnect: int_to_bool(row.get::<_, i64>(68)?),
                    connect_timeout_ms: row.get(69)?,
                    health_check_ms: row.get(70)?,
                },
            })
        } else {
            None
        },
        vnc: parse_vnc_config(row.get(71)?, row.get(72)?),
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn optional_secret_ref(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn parse_vnc_config(params_json: Option<String>, secret_refs_json: Option<String>) -> VncConfigDto {
    let params = params_json
        .as_deref()
        .and_then(|value| serde_json::from_str(value).ok())
        .unwrap_or_default();
    let secret_refs = secret_refs_json
        .as_deref()
        .and_then(|value| serde_json::from_str(value).ok())
        .unwrap_or_default();
    normalize_vnc_config(VncConfigDto {
        params,
        secret_refs,
    })
}

fn protocol_from_str(value: &str) -> rusqlite::Result<ConnectionProtocol> {
    match value {
        "ssh" => Ok(ConnectionProtocol::Ssh),
        "mosh" => Ok(ConnectionProtocol::Mosh),
        "telnet" => Ok(ConnectionProtocol::Telnet),
        "rlogin" => Ok(ConnectionProtocol::Rlogin),
        "serial" => Ok(ConnectionProtocol::Serial),
        "rdp" => Ok(ConnectionProtocol::Rdp),
        "vnc" => Ok(ConnectionProtocol::Vnc),
        other => Err(rusqlite::Error::FromSqlConversionFailure(
            0,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("Unknown protocol value: {other}"),
            )),
        )),
    }
}

fn ssh_auth_mode_from_str(value: &str) -> rusqlite::Result<crate::types::SshAuthMode> {
    match value {
        "password" => Ok(crate::types::SshAuthMode::Password),
        "privateKey" => Ok(crate::types::SshAuthMode::PrivateKey),
        "keyboardInteractive" => Ok(crate::types::SshAuthMode::KeyboardInteractive),
        other => Err(rusqlite::Error::FromSqlConversionFailure(
            0,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("Unknown SSH auth mode value: {other}"),
            )),
        )),
    }
}

fn legacy_login_mode_from_str(value: &str) -> rusqlite::Result<LegacyLoginMode> {
    match value {
        "interactive" => Ok(LegacyLoginMode::Interactive),
        "autoPrompt" => Ok(LegacyLoginMode::AutoPrompt),
        other => Err(rusqlite::Error::FromSqlConversionFailure(
            0,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("Unknown legacy login mode value: {other}"),
            )),
        )),
    }
}

fn int_to_bool(value: i64) -> bool {
    value != 0
}
