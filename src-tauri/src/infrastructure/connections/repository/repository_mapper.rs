use rusqlite::Row;

use crate::types::{
    ConnectionConfigNodeDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionNodeKind,
    VncAdvancedOptionsDto,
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
        serial_data_bits: row.get(40)?,
        serial_stop_bits: row.get(41)?,
        serial_parity: row.get(42)?,
        serial_flow_control: row.get(43)?,
        serial_local_echo: int_to_bool(row.get(44)?),
        serial_rts_on_connect: int_to_bool(row.get(45)?),
        serial_dtr_on_connect: int_to_bool(row.get(46)?),
        rdp_domain: row.get(47)?,
        rdp_color_depth: row.get(48)?,
        rdp_audio_mode: row.get(49)?,
        rdp_admin_mode: int_to_bool(row.get(50)?),
        vnc_schema_version: row.get(51)?,
        vnc_labels: parse_labels_json(row.get(52)?),
        vnc_view_only: int_to_bool(row.get(53)?),
        vnc_shared_session: int_to_bool(row.get(54)?),
        vnc_fullscreen: int_to_bool(row.get(55)?),
        vnc_map_clipboard: int_to_bool(row.get(56)?),
        vnc_picture_quality: row.get(57)?,
        vnc_scaling_mode: row.get(58)?,
        vnc_preserve_aspect_ratio: int_to_bool(row.get(59)?),
        vnc_key_passthrough: int_to_bool(row.get(60)?),
        vnc_preferred_encoding: row.get(61)?,
        vnc_color_level: row.get(62)?,
        vnc_compression_level: row.get(63)?,
        vnc_quality_level: row.get(64)?,
        vnc_cursor_mode: row.get(65)?,
        vnc_tls_mode: row.get(66)?,
        vnc_tls_server_name: row.get(67)?,
        vnc_auth_mode: row.get(68)?,
        vnc_encryption_policy: row.get(69)?,
        vnc_advanced_options: parse_advanced_options_json(row.get(70)?),
        transport_priority: row.get(71)?,
        quic_enabled: int_to_bool(row.get(72)?),
        nat_mode: row.get(73)?,
        stun_servers: row.get(74)?,
        turn_servers: row.get(75)?,
        relay_endpoint: row.get(76)?,
        relay_token: row.get(77)?,
    }))
}

fn parse_labels_json(raw: String) -> Vec<String> {
    let parsed = serde_json::from_str::<Vec<String>>(&raw).unwrap_or_default();
    parsed
        .into_iter()
        .map(|label| label.trim().to_string())
        .filter(|label| !label.is_empty())
        .collect()
}

fn parse_advanced_options_json(raw: String) -> VncAdvancedOptionsDto {
    serde_json::from_str::<VncAdvancedOptionsDto>(&raw).unwrap_or_default()
}
