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
        tunnel_enabled: int_to_bool(row.get(23)?),
        tunnel_host: row.get(24)?,
        tunnel_port: row.get(25)?,
        rdp_resolution: row.get(26)?,
        rdp_fullscreen: int_to_bool(row.get(27)?),
        rdp_map_clipboard: int_to_bool(row.get(28)?),
        rdp_local_drives: int_to_bool(row.get(29)?),
        rdp_smart_acceleration: int_to_bool(row.get(30)?),
        ssh_agent_forward: int_to_bool(row.get(31)?),
        ssh_compression: int_to_bool(row.get(32)?),
        ssh_strict_host_key: int_to_bool(row.get(33)?),
        ssh_x11_forward: int_to_bool(row.get(34)?),
        ssh_keepalive_seconds: row.get(35)?,
        mosh_ssh_port: row.get(36)?,
        mosh_predict_mode: row.get(37)?,
        mosh_server_command: row.get(38)?,
        mosh_udp_port_range: row.get(39)?,
        legacy_login_mode: super::repository_codec::legacy_login_mode_from_str(
            row.get_ref(40)?.as_str()?,
        )?,
        serial_data_bits: row.get(41)?,
        serial_stop_bits: row.get(42)?,
        serial_parity: row.get(43)?,
        serial_flow_control: row.get(44)?,
        serial_local_echo: int_to_bool(row.get(45)?),
        serial_rts_on_connect: int_to_bool(row.get(46)?),
        serial_dtr_on_connect: int_to_bool(row.get(47)?),
        rdp_domain: row.get(48)?,
        rdp_color_depth: row.get(49)?,
        rdp_audio_mode: row.get(50)?,
        rdp_admin_mode: int_to_bool(row.get(51)?),
        rdp_dynamic_resize: int_to_bool(row.get(52)?),
        rdp_printer_redirect: int_to_bool(row.get(53)?),
        rdp_target_fps: row.get(54)?,
        rdp_backup_targets: row.get(55)?,
        rdp_auto_reconnect: int_to_bool(row.get(56)?),
        rdp_connect_timeout_ms: row.get(57)?,
        rdp_health_check_ms: row.get(58)?,
        rdp_legacy_security_enabled: int_to_bool(row.get(59)?),
        rdp_tls_validation: row.get(60)?,
        vnc: parse_vnc_config(row.get(61)?, row.get(62)?),
        transport_priority: row.get(63)?,
        quic_enabled: int_to_bool(row.get(64)?),
        nat_mode: row.get(65)?,
        stun_servers: row.get(66)?,
        turn_servers: row.get(67)?,
        relay_endpoint: row.get(68)?,
        relay_token: row.get(69)?,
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
