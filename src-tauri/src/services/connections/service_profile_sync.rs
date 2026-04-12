use rusqlite::params;
use uuid::Uuid;

use super::ConnectionService;
use crate::db;
use crate::errors::Result;
use crate::types::{ConnectionConfigNodeDto, ConnectionProtocol};

use super::service_secrets::{delete_secret_tx, upsert_secret_tx};

impl ConnectionService {
    pub(super) fn sync_profile_from_config(&self, config: &ConnectionConfigNodeDto) -> Result<()> {
        let now = crate::utils::unix_timestamp_ms() as i64;
        db::with_tx(|tx| {
            let profile_id = tx
                .query_optional(
                    "SELECT profile_id FROM connection_profiles WHERE node_id = ?1",
                    params![config.id.clone()],
                    |row| row.get::<_, String>(0),
                )?
                .unwrap_or_else(|| Uuid::new_v4().to_string());

            db::tx_execute(
                tx,
                "INSERT INTO connection_profiles (profile_id, node_id, protocol, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(node_id) DO UPDATE SET
                   protocol = excluded.protocol,
                   updated_at = excluded.updated_at",
                params![
                    profile_id,
                    config.id,
                    protocol_to_str(config.protocol),
                    config.created_at,
                    now
                ],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO profile_common (profile_id, host, port, username, remark)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(profile_id) DO UPDATE SET
                   host = excluded.host,
                   port = excluded.port,
                   username = excluded.username,
                   remark = excluded.remark",
                params![
                    profile_id,
                    config.host,
                    config.port,
                    if matches!(config.protocol, ConnectionProtocol::Vnc) {
                        String::new()
                    } else {
                        config.username.clone()
                    },
                    config.remark
                ],
            )?;

            let password_ref = format!("{profile_id}:password");
            let private_key_ref = format!("{profile_id}:private_key");
            let private_key_passphrase_ref = format!("{profile_id}:private_key_passphrase");
            let proxy_password_ref = format!("{profile_id}:proxy_password");
            let relay_token_ref = format!("{profile_id}:relay_token");

            db::tx_execute(
                tx,
                "INSERT INTO profile_transport_policy (
                    profile_id, proxy_type, proxy_host, proxy_port, proxy_username, proxy_secret_ref,
                    keepalive_seconds, retry_max_attempts, retry_backoff_base_ms, retry_backoff_max_ms,
                    jitter_ratio, route_probe_timeout_ms, route_health_window_ms,
                    transport_priority, quic_enabled, nat_mode, stun_servers, turn_servers,
                    relay_endpoint, relay_token_secret_ref
                 ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20
                 )
                 ON CONFLICT(profile_id) DO UPDATE SET
                    proxy_type = excluded.proxy_type,
                    proxy_host = excluded.proxy_host,
                    proxy_port = excluded.proxy_port,
                    proxy_username = excluded.proxy_username,
                    proxy_secret_ref = excluded.proxy_secret_ref,
                    keepalive_seconds = excluded.keepalive_seconds,
                    retry_max_attempts = excluded.retry_max_attempts,
                    retry_backoff_base_ms = excluded.retry_backoff_base_ms,
                    retry_backoff_max_ms = excluded.retry_backoff_max_ms,
                    jitter_ratio = excluded.jitter_ratio,
                    route_probe_timeout_ms = excluded.route_probe_timeout_ms,
                    route_health_window_ms = excluded.route_health_window_ms,
                    transport_priority = excluded.transport_priority,
                    quic_enabled = excluded.quic_enabled,
                    nat_mode = excluded.nat_mode,
                    stun_servers = excluded.stun_servers,
                    turn_servers = excluded.turn_servers,
                    relay_endpoint = excluded.relay_endpoint,
                    relay_token_secret_ref = excluded.relay_token_secret_ref",
                params![
                    profile_id,
                    config.proxy_type,
                    config.proxy_host,
                    config.proxy_port,
                    config.proxy_username,
                    proxy_password_ref,
                    config.ssh_keepalive_seconds,
                    config.retry_max_attempts,
                    config.retry_backoff_base_ms,
                    config.retry_backoff_max_ms,
                    config.retry_jitter_ratio,
                    config.route_probe_timeout_ms,
                    config.route_health_window_ms,
                    config.transport_priority,
                    bool_to_int(config.quic_enabled),
                    config.nat_mode,
                    config.stun_servers,
                    config.turn_servers,
                    config.relay_endpoint,
                    relay_token_ref
                ],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO profile_tunnel_policy (
                    profile_id, tunnel_enabled, tunnel_host, tunnel_port, tunnel_auth_secret_ref
                 ) VALUES (?1, ?2, ?3, ?4, '')
                 ON CONFLICT(profile_id) DO UPDATE SET
                    tunnel_enabled = excluded.tunnel_enabled,
                    tunnel_host = excluded.tunnel_host,
                    tunnel_port = excluded.tunnel_port",
                params![
                    profile_id,
                    bool_to_int(config.tunnel_enabled),
                    config.tunnel_host,
                    config.tunnel_port
                ],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO profile_security_policy (profile_id, strict_remote_identity, tls_mode, tls_server_name)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(profile_id) DO UPDATE SET
                    strict_remote_identity = excluded.strict_remote_identity,
                    tls_mode = excluded.tls_mode,
                    tls_server_name = excluded.tls_server_name",
                params![
                    profile_id,
                    bool_to_int(if matches!(config.protocol, ConnectionProtocol::Vnc) {
                        false
                    } else {
                        config.ssh_strict_host_key
                    }),
                    "auto",
                    String::new()
                ],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO profile_terminal_policy (profile_id, terminal_encoding, terminal_type, startup_command)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(profile_id) DO UPDATE SET
                    terminal_encoding = excluded.terminal_encoding,
                    terminal_type = excluded.terminal_type,
                    startup_command = excluded.startup_command",
                params![
                    profile_id,
                    config.terminal_encoding,
                    config.terminal_type,
                    config.startup_command
                ],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO profile_auth_policy (
                    profile_id, auth_mode, password_secret_ref, private_key_secret_ref, private_key_passphrase_secret_ref
                 ) VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(profile_id) DO UPDATE SET
                    auth_mode = excluded.auth_mode,
                    password_secret_ref = excluded.password_secret_ref,
                    private_key_secret_ref = excluded.private_key_secret_ref,
                    private_key_passphrase_secret_ref = excluded.private_key_passphrase_secret_ref",
                params![
                    profile_id,
                    ssh_auth_mode_to_str(config.ssh_auth_mode),
                    password_ref,
                    private_key_ref,
                    private_key_passphrase_ref
                ],
            )?;

            db::tx_execute(
                tx,
                "DELETE FROM profile_ssh_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_mosh_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_telnet_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rlogin_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_serial_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_endpoint WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_security WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_display WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_graphics WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_channels WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_ha WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_vnc_config WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;

            match config.protocol {
                ConnectionProtocol::Ssh => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_ssh_ext (profile_id, agent_forward, compression, x11_forward)
                         VALUES (?1, ?2, ?3, ?4)",
                        params![
                            profile_id,
                            bool_to_int(config.ssh_agent_forward),
                            bool_to_int(config.ssh_compression),
                            bool_to_int(config.ssh_x11_forward)
                        ],
                    )?;
                }
                ConnectionProtocol::Mosh => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_ssh_ext (profile_id, agent_forward, compression, x11_forward)
                         VALUES (?1, ?2, ?3, ?4)",
                        params![
                            profile_id,
                            bool_to_int(config.ssh_agent_forward),
                            bool_to_int(config.ssh_compression),
                            bool_to_int(config.ssh_x11_forward)
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_mosh_ext (profile_id, ssh_port, predict_mode, server_command, udp_port_range)
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![
                            profile_id,
                            config.mosh_ssh_port,
                            config.mosh_predict_mode,
                            config.mosh_server_command,
                            config.mosh_udp_port_range
                        ],
                    )?;
                }
                ConnectionProtocol::Serial => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_serial_ext (
                          profile_id, data_bits, stop_bits, parity, flow_control, local_echo, rts_on_connect, dtr_on_connect
                         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                        params![
                            profile_id,
                            config.serial_data_bits,
                            config.serial_stop_bits,
                            config.serial_parity,
                            config.serial_flow_control,
                            bool_to_int(config.serial_local_echo),
                            bool_to_int(config.serial_rts_on_connect),
                            bool_to_int(config.serial_dtr_on_connect)
                        ],
                    )?;
                }
                ConnectionProtocol::Rdp => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_endpoint (
                           profile_id, domain, admin_mode, backup_targets
                         ) VALUES (?1, ?2, ?3, ?4)",
                        params![
                            profile_id,
                            config.rdp_domain,
                            bool_to_int(config.rdp_admin_mode),
                            config.rdp_backup_targets,
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_security (
                           profile_id, security_mode, legacy_rdp_security_enabled, tls_validation
                         ) VALUES (?1, ?2, ?3, ?4)",
                        params![
                            profile_id,
                            "autoSecure",
                            bool_to_int(config.rdp_legacy_security_enabled),
                            config.rdp_tls_validation,
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_display (
                           profile_id, resolution, fullscreen, dynamic_resize, color_depth
                         ) VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![
                            profile_id,
                            config.rdp_resolution,
                            bool_to_int(config.rdp_fullscreen),
                            bool_to_int(config.rdp_dynamic_resize),
                            config.rdp_color_depth,
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_graphics (
                           profile_id, smart_acceleration, target_fps
                         ) VALUES (?1, ?2, ?3)",
                        params![
                            profile_id,
                            bool_to_int(config.rdp_smart_acceleration),
                            config.rdp_target_fps,
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_channels (
                           profile_id, map_clipboard, local_drives, printer_redirect, audio_mode
                         ) VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![
                            profile_id,
                            bool_to_int(config.rdp_map_clipboard),
                            bool_to_int(config.rdp_local_drives),
                            bool_to_int(config.rdp_printer_redirect),
                            match config.rdp_audio_mode.as_str() {
                                "local" => "remotePlayback",
                                "mute" => "mute",
                                _ => "localPlayback",
                            },
                        ],
                    )?;
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rdp_ha (
                           profile_id, auto_reconnect, connect_timeout_ms, health_check_ms
                         ) VALUES (?1, ?2, ?3, ?4)",
                        params![
                            profile_id,
                            bool_to_int(config.rdp_auto_reconnect),
                            config.rdp_connect_timeout_ms,
                            config.rdp_health_check_ms,
                        ],
                    )?;
                }
                ConnectionProtocol::Vnc => {
                    let mut vnc_secret_refs = config.vnc.secret_refs.clone();
                    let vnc_password = config
                        .vnc
                        .params
                        .get("Password")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or_default()
                        .to_string();
                    let existing_vnc_password_ref = vnc_secret_refs.get("Password").cloned();
                    if !vnc_password.trim().is_empty() {
                        let secret_ref = vnc_secret_refs
                            .entry("Password".to_string())
                            .or_insert_with(|| format!("{profile_id}:vnc:Password"))
                            .clone();
                        upsert_secret_tx(tx, &secret_ref, &vnc_password, now)?;
                    } else if let Some(secret_ref) = existing_vnc_password_ref {
                        delete_secret_tx(tx, &secret_ref)?;
                        vnc_secret_refs.remove("Password");
                    }
                    let params_json = serde_json::to_string(&config.vnc.params)
                        .unwrap_or_else(|_| "{}".to_string());
                    let secret_refs_json = serde_json::to_string(&vnc_secret_refs)
                        .unwrap_or_else(|_| "{}".to_string());
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_vnc_config (profile_id, params_json, secret_refs_json)
                         VALUES (?1, ?2, ?3)",
                        params![profile_id, params_json, secret_refs_json,],
                    )?;
                }
                ConnectionProtocol::Telnet => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_telnet_ext (profile_id, legacy_login_mode)
                         VALUES (?1, ?2)",
                        params![
                            profile_id,
                            legacy_login_mode_to_str(config.legacy_login_mode),
                        ],
                    )?;
                }
                ConnectionProtocol::Rlogin => {
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_rlogin_ext (profile_id, legacy_login_mode)
                         VALUES (?1, ?2)",
                        params![
                            profile_id,
                            legacy_login_mode_to_str(config.legacy_login_mode),
                        ],
                    )?;
                }
            }

            upsert_secret_tx(tx, &password_ref, &config.password, now)?;
            upsert_secret_tx(tx, &private_key_ref, &config.private_key, now)?;
            upsert_secret_tx(
                tx,
                &private_key_passphrase_ref,
                &config.private_key_passphrase,
                now,
            )?;
            upsert_secret_tx(tx, &proxy_password_ref, &config.proxy_password, now)?;
            upsert_secret_tx(tx, &relay_token_ref, &config.relay_token, now)?;

            Ok(())
        })
    }
}

fn bool_to_int(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

fn ssh_auth_mode_to_str(mode: crate::types::SshAuthMode) -> &'static str {
    match mode {
        crate::types::SshAuthMode::Password => "password",
        crate::types::SshAuthMode::PrivateKey => "privateKey",
        crate::types::SshAuthMode::KeyboardInteractive => "keyboardInteractive",
    }
}

fn protocol_to_str(protocol: ConnectionProtocol) -> &'static str {
    match protocol {
        ConnectionProtocol::Ssh => "ssh",
        ConnectionProtocol::Mosh => "mosh",
        ConnectionProtocol::Telnet => "telnet",
        ConnectionProtocol::Rlogin => "rlogin",
        ConnectionProtocol::Serial => "serial",
        ConnectionProtocol::Rdp => "rdp",
        ConnectionProtocol::Vnc => "vnc",
    }
}

fn legacy_login_mode_to_str(mode: crate::types::LegacyLoginMode) -> &'static str {
    match mode {
        crate::types::LegacyLoginMode::Interactive => "interactive",
        crate::types::LegacyLoginMode::AutoPrompt => "autoPrompt",
    }
}
