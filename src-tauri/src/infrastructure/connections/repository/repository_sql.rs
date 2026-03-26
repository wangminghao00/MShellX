use rusqlite::params;

use crate::db::{self, DbTx};
use crate::errors::{AppError, Result};
use crate::types::{ConnectionConfigNodeDto, ConnectionFolderNodeDto};

pub(super) const LIST_SQL: &str = "SELECT
        n.id, n.kind, n.parent_id, n.name, n.created_at, n.updated_at,
        COALESCE(p.protocol, 'ssh'),
        COALESCE(pc.host, ''),
        COALESCE(pc.port, 22),
        COALESCE(pc.remark, ''),
        COALESCE(ap.auth_mode, 'password'),
        COALESCE(pc.username, ''),
        '' AS password,
        '' AS private_key,
        '' AS private_key_passphrase,
        COALESCE(tm.terminal_encoding, 'utf-8'),
        COALESCE(tm.terminal_type, 'xterm-256color'),
        COALESCE(tm.startup_command, ''),
        COALESCE(tp.proxy_type, 'none'),
        COALESCE(tp.proxy_host, ''),
        COALESCE(tp.proxy_port, 1080),
        COALESCE(tp.proxy_username, ''),
        '' AS proxy_password,
        0 AS tunnel_enabled,
        '' AS tunnel_host,
        22 AS tunnel_port,
        COALESCE(re.resolution, '1920x1080'),
        COALESCE(re.fullscreen, 0),
        COALESCE(re.map_clipboard, 1),
        COALESCE(re.local_drives, 0),
        COALESCE(re.smart_acceleration, 1),
        COALESCE(se.agent_forward, 0),
        COALESCE(se.compression, 0),
        COALESCE(sp.strict_remote_identity, 0),
        COALESCE(se.x11_forward, 0),
        COALESCE(tp.keepalive_seconds, 30),
        COALESCE(me.ssh_port, 22),
        COALESCE(me.predict_mode, 'adaptive'),
        COALESCE(me.server_command, ''),
        COALESCE(me.udp_port_range, ''),
        COALESCE(sre.data_bits, 8),
        COALESCE(sre.stop_bits, '1'),
        COALESCE(sre.parity, 'none'),
        COALESCE(sre.flow_control, 'none'),
        COALESCE(sre.local_echo, 0),
        COALESCE(sre.rts_on_connect, 1),
        COALESCE(sre.dtr_on_connect, 1),
        COALESCE(re.domain, ''),
        COALESCE(re.color_depth, '32'),
        COALESCE(re.audio_mode, 'redirect'),
        COALESCE(re.admin_mode, 0),
        COALESCE(ve.labels_json, '[]'),
        COALESCE(ve.auth_mode, 'auto'),
        COALESCE(ve.security_policy, 'serverChoice'),
        COALESCE(ve.launch_window_mode, 'normal'),
        COALESCE(ve.scaling_mode, 'fit'),
        COALESCE(ve.scale_percent, 125),
        COALESCE(ve.preserve_aspect_ratio, 1),
        COALESCE(ve.key_passthrough, 1),
        COALESCE(ve.cursor_mode, 'remote'),
        COALESCE(ve.session_preset, 'wanBalanced'),
        COALESCE(ve.target_fps, 30),
        COALESCE(ve.bandwidth_mode, 'auto'),
        COALESCE(ve.bandwidth_limit_kib, 0),
        COALESCE(ve.preferred_encoding, 'auto'),
        COALESCE(ve.color_level, 'full'),
        COALESCE(ve.compression_level, 6),
        COALESCE(ve.quality_level, 6),
        COALESCE(ve.view_only, 0),
        COALESCE(ve.shared_session, 1),
        COALESCE(ve.map_clipboard, 1),
        COALESCE(ve.tls_server_name, sp.tls_server_name, ''),
        COALESCE(tp.transport_priority, 'tcp,quic,relay'),
        COALESCE(tp.quic_enabled, 0),
        COALESCE(tp.nat_mode, 'off'),
        COALESCE(tp.stun_servers, ''),
        COALESCE(tp.turn_servers, ''),
        COALESCE(tp.relay_endpoint, ''),
        '' AS relay_token
     FROM connection_nodes n
     LEFT JOIN connection_profiles p ON p.node_id = n.id
     LEFT JOIN profile_common pc ON pc.profile_id = p.profile_id
     LEFT JOIN profile_transport_policy tp ON tp.profile_id = p.profile_id
     LEFT JOIN profile_security_policy sp ON sp.profile_id = p.profile_id
     LEFT JOIN profile_terminal_policy tm ON tm.profile_id = p.profile_id
     LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
     LEFT JOIN profile_ssh_ext se ON se.profile_id = p.profile_id
     LEFT JOIN profile_mosh_ext me ON me.profile_id = p.profile_id
     LEFT JOIN profile_serial_ext sre ON sre.profile_id = p.profile_id
     LEFT JOIN profile_rdp_ext re ON re.profile_id = p.profile_id
     LEFT JOIN profile_vnc_ext ve ON ve.profile_id = p.profile_id
     ORDER BY n.kind ASC, COALESCE(n.parent_id, ''), n.sort_order ASC, n.created_at ASC";

pub(super) const GET_BY_ID_SQL: &str = "SELECT
        n.id, n.kind, n.parent_id, n.name, n.created_at, n.updated_at,
        COALESCE(p.protocol, 'ssh'),
        COALESCE(pc.host, ''),
        COALESCE(pc.port, 22),
        COALESCE(pc.remark, ''),
        COALESCE(ap.auth_mode, 'password'),
        COALESCE(pc.username, ''),
        '' AS password,
        '' AS private_key,
        '' AS private_key_passphrase,
        COALESCE(tm.terminal_encoding, 'utf-8'),
        COALESCE(tm.terminal_type, 'xterm-256color'),
        COALESCE(tm.startup_command, ''),
        COALESCE(tp.proxy_type, 'none'),
        COALESCE(tp.proxy_host, ''),
        COALESCE(tp.proxy_port, 1080),
        COALESCE(tp.proxy_username, ''),
        '' AS proxy_password,
        0 AS tunnel_enabled,
        '' AS tunnel_host,
        22 AS tunnel_port,
        COALESCE(re.resolution, '1920x1080'),
        COALESCE(re.fullscreen, 0),
        COALESCE(re.map_clipboard, 1),
        COALESCE(re.local_drives, 0),
        COALESCE(re.smart_acceleration, 1),
        COALESCE(se.agent_forward, 0),
        COALESCE(se.compression, 0),
        COALESCE(sp.strict_remote_identity, 0),
        COALESCE(se.x11_forward, 0),
        COALESCE(tp.keepalive_seconds, 30),
        COALESCE(me.ssh_port, 22),
        COALESCE(me.predict_mode, 'adaptive'),
        COALESCE(me.server_command, ''),
        COALESCE(me.udp_port_range, ''),
        COALESCE(sre.data_bits, 8),
        COALESCE(sre.stop_bits, '1'),
        COALESCE(sre.parity, 'none'),
        COALESCE(sre.flow_control, 'none'),
        COALESCE(sre.local_echo, 0),
        COALESCE(sre.rts_on_connect, 1),
        COALESCE(sre.dtr_on_connect, 1),
        COALESCE(re.domain, ''),
        COALESCE(re.color_depth, '32'),
        COALESCE(re.audio_mode, 'redirect'),
        COALESCE(re.admin_mode, 0),
        COALESCE(ve.labels_json, '[]'),
        COALESCE(ve.auth_mode, 'auto'),
        COALESCE(ve.security_policy, 'serverChoice'),
        COALESCE(ve.launch_window_mode, 'normal'),
        COALESCE(ve.scaling_mode, 'fit'),
        COALESCE(ve.scale_percent, 125),
        COALESCE(ve.preserve_aspect_ratio, 1),
        COALESCE(ve.key_passthrough, 1),
        COALESCE(ve.cursor_mode, 'remote'),
        COALESCE(ve.session_preset, 'wanBalanced'),
        COALESCE(ve.target_fps, 30),
        COALESCE(ve.bandwidth_mode, 'auto'),
        COALESCE(ve.bandwidth_limit_kib, 0),
        COALESCE(ve.preferred_encoding, 'auto'),
        COALESCE(ve.color_level, 'full'),
        COALESCE(ve.compression_level, 6),
        COALESCE(ve.quality_level, 6),
        COALESCE(ve.view_only, 0),
        COALESCE(ve.shared_session, 1),
        COALESCE(ve.map_clipboard, 1),
        COALESCE(ve.tls_server_name, sp.tls_server_name, ''),
        COALESCE(tp.transport_priority, 'tcp,quic,relay'),
        COALESCE(tp.quic_enabled, 0),
        COALESCE(tp.nat_mode, 'off'),
        COALESCE(tp.stun_servers, ''),
        COALESCE(tp.turn_servers, ''),
        COALESCE(tp.relay_endpoint, ''),
        '' AS relay_token
     FROM connection_nodes n
     LEFT JOIN connection_profiles p ON p.node_id = n.id
     LEFT JOIN profile_common pc ON pc.profile_id = p.profile_id
     LEFT JOIN profile_transport_policy tp ON tp.profile_id = p.profile_id
     LEFT JOIN profile_security_policy sp ON sp.profile_id = p.profile_id
     LEFT JOIN profile_terminal_policy tm ON tm.profile_id = p.profile_id
     LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
     LEFT JOIN profile_ssh_ext se ON se.profile_id = p.profile_id
     LEFT JOIN profile_mosh_ext me ON me.profile_id = p.profile_id
     LEFT JOIN profile_serial_ext sre ON sre.profile_id = p.profile_id
     LEFT JOIN profile_rdp_ext re ON re.profile_id = p.profile_id
     LEFT JOIN profile_vnc_ext ve ON ve.profile_id = p.profile_id
     WHERE n.id = ?1";

pub(super) fn insert_config_node_row(
    tx: &DbTx<'_>,
    node_id: &str,
    parent_id: Option<&str>,
    name: &str,
    now: i64,
) -> Result<()> {
    db::tx_execute(
        tx,
        "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
         VALUES (?1, 'config', ?2, ?3, 0, ?4, ?5)",
        params![node_id, parent_id, name, now, now],
    )
    .map_err(|error| AppError::Other(format!("Insert connection node failed: {error}")))?;
    Ok(())
}

pub(super) fn update_config_node_row(
    tx: &DbTx<'_>,
    node_id: &str,
    name: &str,
    now: i64,
) -> Result<()> {
    let updated = db::tx_execute(
        tx,
        "UPDATE connection_nodes
         SET name = ?1, updated_at = ?2
         WHERE id = ?3 AND kind = 'config'",
        params![name, now, node_id],
    )
    .map_err(|error| AppError::Other(format!("Update connection node failed: {error}")))?;

    if updated == 0 {
        return Err(AppError::ConnectionNodeNotFound(node_id.to_string()));
    }
    Ok(())
}

pub(super) fn insert_imported_folder_row(
    tx: &DbTx<'_>,
    folder: &ConnectionFolderNodeDto,
) -> Result<()> {
    db::tx_execute(
        tx,
        "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
         VALUES (?1, 'folder', ?2, ?3, 0, ?4, ?5)",
        params![
            folder.id,
            folder.parent_id,
            folder.name,
            folder.created_at,
            folder.updated_at
        ],
    )?;
    Ok(())
}

pub(super) fn insert_imported_config_row(
    tx: &DbTx<'_>,
    config: &ConnectionConfigNodeDto,
) -> Result<()> {
    db::tx_execute(
        tx,
        "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
         VALUES (?1, 'config', ?2, ?3, 0, ?4, ?5)",
        params![config.id, config.parent_id, config.name, config.created_at, config.updated_at],
    )?;
    Ok(())
}
