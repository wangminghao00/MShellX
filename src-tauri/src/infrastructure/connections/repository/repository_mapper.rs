use rusqlite::Row;

use crate::types::{
    normalize_vnc_config, ConnectionConfigNodeDto, ConnectionFolderNodeDto, ConnectionNodeDto,
    ConnectionNodeKind, VncConfigDto,
};

use super::repository_codec::{
    int_to_bool, node_kind_from_str, protocol_from_str, ssh_auth_mode_from_str,
};

pub(super) fn map_connection_node(row: &Row<'_>) -> rusqlite::Result<ConnectionNodeDto> {
    let kind_raw: String = row.get(1)?;
    let kind = node_kind_from_str(&kind_raw)?;

    if kind == ConnectionNodeKind::Folder {
        return Ok(ConnectionNodeDto::Folder(ConnectionFolderNodeDto {
            id: row.get(0)?,
            kind,
            parent_id: row.get(2)?,
            name: row.get(3)?,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
        }));
    }

    Ok(ConnectionNodeDto::Config(ConnectionConfigNodeDto {
        id: row.get(0)?,
        kind,
        parent_id: row.get(2)?,
        name: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
        protocol: protocol_from_str(row.get_ref(6)?.as_str()?)?,
        host: row.get(7)?,
        port: row.get(8)?,
        remark: row.get(9)?,
        ssh_auth_mode: ssh_auth_mode_from_str(row.get_ref(10)?.as_str()?)?,
        username: row.get(11)?,
        password: row.get(12)?,
        private_key: row.get(13)?,
        private_key_passphrase: row.get(14)?,
        terminal_encoding: row.get(15)?,
        terminal_type: row.get(16)?,
        startup_command: row.get(17)?,
        proxy_type: row.get(18)?,
        proxy_host: row.get(19)?,
        proxy_port: row.get(20)?,
        proxy_username: row.get(21)?,
        proxy_password: row.get(22)?,
        retry_max_attempts: row.get(23)?,
        retry_backoff_base_ms: row.get(24)?,
        retry_backoff_max_ms: row.get(25)?,
        retry_jitter_ratio: row.get(26)?,
        route_probe_timeout_ms: row.get(27)?,
        route_health_window_ms: row.get(28)?,
        tunnel_enabled: int_to_bool(row.get(29)?),
        tunnel_host: row.get(30)?,
        tunnel_port: row.get(31)?,
        rdp_resolution: row.get(32)?,
        rdp_fullscreen: int_to_bool(row.get(33)?),
        rdp_map_clipboard: int_to_bool(row.get(34)?),
        rdp_local_drives: int_to_bool(row.get(35)?),
        rdp_smart_acceleration: int_to_bool(row.get(36)?),
        ssh_agent_forward: int_to_bool(row.get(37)?),
        ssh_compression: int_to_bool(row.get(38)?),
        ssh_strict_host_key: int_to_bool(row.get(39)?),
        ssh_x11_forward: int_to_bool(row.get(40)?),
        ssh_keepalive_seconds: row.get(41)?,
        mosh_ssh_port: row.get(42)?,
        mosh_predict_mode: row.get(43)?,
        mosh_server_command: row.get(44)?,
        mosh_udp_port_range: row.get(45)?,
        legacy_login_mode: super::repository_codec::legacy_login_mode_from_str(
            row.get_ref(46)?.as_str()?,
        )?,
        serial_data_bits: row.get(47)?,
        serial_stop_bits: row.get(48)?,
        serial_parity: row.get(49)?,
        serial_flow_control: row.get(50)?,
        serial_local_echo: int_to_bool(row.get(51)?),
        serial_rts_on_connect: int_to_bool(row.get(52)?),
        serial_dtr_on_connect: int_to_bool(row.get(53)?),
        rdp_domain: row.get(54)?,
        rdp_color_depth: row.get(55)?,
        rdp_audio_mode: row.get(56)?,
        rdp_admin_mode: int_to_bool(row.get(57)?),
        rdp_dynamic_resize: int_to_bool(row.get(58)?),
        rdp_printer_redirect: int_to_bool(row.get(59)?),
        rdp_target_fps: row.get(60)?,
        rdp_backup_targets: row.get(61)?,
        rdp_auto_reconnect: int_to_bool(row.get(62)?),
        rdp_connect_timeout_ms: row.get(63)?,
        rdp_health_check_ms: row.get(64)?,
        rdp_legacy_security_enabled: int_to_bool(row.get(65)?),
        rdp_tls_validation: row.get(66)?,
        vnc: parse_vnc_config(row.get(67)?, row.get(68)?),
        transport_priority: row.get(69)?,
        quic_enabled: int_to_bool(row.get(70)?),
        nat_mode: row.get(71)?,
        stun_servers: row.get(72)?,
        turn_servers: row.get(73)?,
        relay_endpoint: row.get(74)?,
        relay_token: row.get(75)?,
    }))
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
