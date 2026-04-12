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
        COALESCE(tp.retry_max_attempts, 3),
        COALESCE(tp.retry_backoff_base_ms, 500),
        COALESCE(tp.retry_backoff_max_ms, 5000),
        COALESCE(tp.jitter_ratio, 0.15),
        COALESCE(tp.route_probe_timeout_ms, 2000),
        COALESCE(tp.route_health_window_ms, 15000),
        COALESCE(tnp.tunnel_enabled, 0),
        COALESCE(tnp.tunnel_host, ''),
        COALESCE(tnp.tunnel_port, 22),
        COALESCE(rdd.resolution, '1920x1080'),
        COALESCE(rdd.fullscreen, 0),
        COALESCE(rdc.map_clipboard, 1),
        COALESCE(rdc.local_drives, 0),
        COALESCE(rdg.smart_acceleration, 1),
        COALESCE(se.agent_forward, 0),
        COALESCE(se.compression, 0),
        COALESCE(sp.strict_remote_identity, 0),
        COALESCE(se.x11_forward, 0),
        COALESCE(tp.keepalive_seconds, 30),
        COALESCE(me.ssh_port, 22),
        COALESCE(me.predict_mode, 'adaptive'),
        COALESCE(me.server_command, ''),
        COALESCE(me.udp_port_range, ''),
        COALESCE(te.legacy_login_mode, re.legacy_login_mode, 'interactive'),
        COALESCE(sre.data_bits, 8),
        COALESCE(sre.stop_bits, '1'),
        COALESCE(sre.parity, 'none'),
        COALESCE(sre.flow_control, 'none'),
        COALESCE(sre.local_echo, 0),
        COALESCE(sre.rts_on_connect, 1),
        COALESCE(sre.dtr_on_connect, 1),
        COALESCE(rde.domain, ''),
        COALESCE(rdd.color_depth, '32'),
        CASE COALESCE(rdc.audio_mode, 'localPlayback')
          WHEN 'remotePlayback' THEN 'local'
          WHEN 'mute' THEN 'mute'
          ELSE 'redirect'
        END,
        COALESCE(rde.admin_mode, 0),
        COALESCE(rdd.dynamic_resize, 1),
        COALESCE(rdc.printer_redirect, 0),
        COALESCE(rdg.target_fps, 30),
        COALESCE(rde.backup_targets, ''),
        COALESCE(rdh.auto_reconnect, 1),
        COALESCE(rdh.connect_timeout_ms, 8000),
        COALESCE(rdh.health_check_ms, 5000),
        COALESCE(rds.legacy_rdp_security_enabled, 0),
        COALESCE(rds.tls_validation, 'systemOrTrustStore'),
        vcfg.params_json,
        vcfg.secret_refs_json,
        COALESCE(tp.transport_priority, 'tcp'),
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
     LEFT JOIN profile_tunnel_policy tnp ON tnp.profile_id = p.profile_id
     LEFT JOIN profile_security_policy sp ON sp.profile_id = p.profile_id
     LEFT JOIN profile_terminal_policy tm ON tm.profile_id = p.profile_id
     LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
     LEFT JOIN profile_ssh_ext se ON se.profile_id = p.profile_id
     LEFT JOIN profile_mosh_ext me ON me.profile_id = p.profile_id
      LEFT JOIN profile_telnet_ext te ON te.profile_id = p.profile_id
      LEFT JOIN profile_rlogin_ext re ON re.profile_id = p.profile_id
      LEFT JOIN profile_serial_ext sre ON sre.profile_id = p.profile_id
      LEFT JOIN profile_rdp_endpoint rde ON rde.profile_id = p.profile_id
      LEFT JOIN profile_rdp_security rds ON rds.profile_id = p.profile_id
      LEFT JOIN profile_rdp_display rdd ON rdd.profile_id = p.profile_id
      LEFT JOIN profile_rdp_graphics rdg ON rdg.profile_id = p.profile_id
      LEFT JOIN profile_rdp_channels rdc ON rdc.profile_id = p.profile_id
      LEFT JOIN profile_rdp_ha rdh ON rdh.profile_id = p.profile_id
      LEFT JOIN profile_vnc_config vcfg ON vcfg.profile_id = p.profile_id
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
        COALESCE(tp.retry_max_attempts, 3),
        COALESCE(tp.retry_backoff_base_ms, 500),
        COALESCE(tp.retry_backoff_max_ms, 5000),
        COALESCE(tp.jitter_ratio, 0.15),
        COALESCE(tp.route_probe_timeout_ms, 2000),
        COALESCE(tp.route_health_window_ms, 15000),
        COALESCE(tnp.tunnel_enabled, 0),
        COALESCE(tnp.tunnel_host, ''),
        COALESCE(tnp.tunnel_port, 22),
        COALESCE(rdd.resolution, '1920x1080'),
        COALESCE(rdd.fullscreen, 0),
        COALESCE(rdc.map_clipboard, 1),
        COALESCE(rdc.local_drives, 0),
        COALESCE(rdg.smart_acceleration, 1),
        COALESCE(se.agent_forward, 0),
        COALESCE(se.compression, 0),
        COALESCE(sp.strict_remote_identity, 0),
        COALESCE(se.x11_forward, 0),
        COALESCE(tp.keepalive_seconds, 30),
        COALESCE(me.ssh_port, 22),
        COALESCE(me.predict_mode, 'adaptive'),
        COALESCE(me.server_command, ''),
        COALESCE(me.udp_port_range, ''),
        COALESCE(te.legacy_login_mode, re.legacy_login_mode, 'interactive'),
        COALESCE(sre.data_bits, 8),
        COALESCE(sre.stop_bits, '1'),
        COALESCE(sre.parity, 'none'),
        COALESCE(sre.flow_control, 'none'),
        COALESCE(sre.local_echo, 0),
        COALESCE(sre.rts_on_connect, 1),
        COALESCE(sre.dtr_on_connect, 1),
        COALESCE(rde.domain, ''),
        COALESCE(rdd.color_depth, '32'),
        CASE COALESCE(rdc.audio_mode, 'localPlayback')
          WHEN 'remotePlayback' THEN 'local'
          WHEN 'mute' THEN 'mute'
          ELSE 'redirect'
        END,
        COALESCE(rde.admin_mode, 0),
        COALESCE(rdd.dynamic_resize, 1),
        COALESCE(rdc.printer_redirect, 0),
        COALESCE(rdg.target_fps, 30),
        COALESCE(rde.backup_targets, ''),
        COALESCE(rdh.auto_reconnect, 1),
        COALESCE(rdh.connect_timeout_ms, 8000),
        COALESCE(rdh.health_check_ms, 5000),
        COALESCE(rds.legacy_rdp_security_enabled, 0),
        COALESCE(rds.tls_validation, 'systemOrTrustStore'),
        vcfg.params_json,
        vcfg.secret_refs_json,
        COALESCE(tp.transport_priority, 'tcp'),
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
     LEFT JOIN profile_tunnel_policy tnp ON tnp.profile_id = p.profile_id
     LEFT JOIN profile_security_policy sp ON sp.profile_id = p.profile_id
     LEFT JOIN profile_terminal_policy tm ON tm.profile_id = p.profile_id
     LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
     LEFT JOIN profile_ssh_ext se ON se.profile_id = p.profile_id
     LEFT JOIN profile_mosh_ext me ON me.profile_id = p.profile_id
      LEFT JOIN profile_telnet_ext te ON te.profile_id = p.profile_id
      LEFT JOIN profile_rlogin_ext re ON re.profile_id = p.profile_id
      LEFT JOIN profile_serial_ext sre ON sre.profile_id = p.profile_id
      LEFT JOIN profile_rdp_endpoint rde ON rde.profile_id = p.profile_id
      LEFT JOIN profile_rdp_security rds ON rds.profile_id = p.profile_id
      LEFT JOIN profile_rdp_display rdd ON rdd.profile_id = p.profile_id
      LEFT JOIN profile_rdp_graphics rdg ON rdg.profile_id = p.profile_id
      LEFT JOIN profile_rdp_channels rdc ON rdc.profile_id = p.profile_id
      LEFT JOIN profile_rdp_ha rdh ON rdh.profile_id = p.profile_id
      LEFT JOIN profile_vnc_config vcfg ON vcfg.profile_id = p.profile_id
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

#[cfg(test)]
mod tests {
    use rusqlite::{Connection, OptionalExtension};

    use super::{GET_BY_ID_SQL, LIST_SQL};
    use crate::types::ConnectionNodeDto;

    const SCHEMA_SQL: &str = include_str!("../../../../../sqlite-schema.sql");

    #[test]
    fn list_sql_executes_against_current_schema() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(SCHEMA_SQL)
            .expect("initialize schema");

        let mut stmt = connection.prepare(LIST_SQL).expect("prepare list sql");
        let rows = stmt
            .query_map([], super::super::repository_mapper::map_connection_node)
            .expect("run list query");
        let nodes = rows
            .collect::<std::result::Result<Vec<_>, _>>()
            .expect("collect list rows");

        assert!(nodes.is_empty());
    }

    #[test]
    fn get_by_id_sql_executes_against_current_schema() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(SCHEMA_SQL)
            .expect("initialize schema");
        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, 'folder', NULL, ?2, 0, ?3, ?4)",
                ("folder-1", "Folder", 1_i64, 1_i64),
            )
            .expect("seed folder row");

        let mut stmt = connection
            .prepare(GET_BY_ID_SQL)
            .expect("prepare get-by-id sql");
        let node = stmt
            .query_row(
                ["folder-1"],
                super::super::repository_mapper::map_connection_node,
            )
            .optional()
            .expect("run get-by-id query");

        assert!(matches!(node, Some(ConnectionNodeDto::Folder(_))));
    }

    #[test]
    fn list_sql_defaults_legacy_login_mode_to_interactive_when_ext_absent() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(SCHEMA_SQL)
            .expect("initialize schema");
        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, 'config', NULL, ?2, 0, ?3, ?4)",
                ("node-1", "legacy", 1_i64, 1_i64),
            )
            .expect("seed config node");

        let mut stmt = connection.prepare(LIST_SQL).expect("prepare list sql");
        let rows = stmt
            .query_map([], super::super::repository_mapper::map_connection_node)
            .expect("run list query");
        let nodes = rows
            .collect::<std::result::Result<Vec<_>, _>>()
            .expect("collect list rows");
        let config = nodes
            .into_iter()
            .find_map(|node| match node {
                ConnectionNodeDto::Config(config) => Some(config),
                ConnectionNodeDto::Folder(_) => None,
            })
            .expect("expected config row");
        assert!(matches!(
            config.legacy_login_mode,
            crate::types::LegacyLoginMode::Interactive
        ));
    }

    #[test]
    fn list_sql_reads_legacy_login_mode_from_telnet_and_rlogin_extensions() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(SCHEMA_SQL)
            .expect("initialize schema");

        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, 'config', NULL, ?2, 0, ?3, ?4)",
                ("node-telnet", "telnet-config", 1_i64, 1_i64),
            )
            .expect("seed telnet config node");
        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, 'config', NULL, ?2, 0, ?3, ?4)",
                ("node-rlogin", "rlogin-config", 1_i64, 1_i64),
            )
            .expect("seed rlogin config node");

        connection
            .execute(
                "INSERT INTO connection_profiles (profile_id, node_id, protocol, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-telnet", "node-telnet", "telnet", 1_i64, 1_i64),
            )
            .expect("seed telnet profile");
        connection
            .execute(
                "INSERT INTO connection_profiles (profile_id, node_id, protocol, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-rlogin", "node-rlogin", "rlogin", 1_i64, 1_i64),
            )
            .expect("seed rlogin profile");

        connection
            .execute(
                "INSERT INTO profile_common (profile_id, host, port, username, remark)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-telnet", "127.0.0.1", 23_i64, "root", ""),
            )
            .expect("seed telnet profile common");
        connection
            .execute(
                "INSERT INTO profile_common (profile_id, host, port, username, remark)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-rlogin", "127.0.0.1", 513_i64, "oracle", ""),
            )
            .expect("seed rlogin profile common");

        connection
            .execute(
                "INSERT INTO profile_telnet_ext (profile_id, legacy_login_mode)
                 VALUES (?1, ?2)",
                ("profile-telnet", "autoPrompt"),
            )
            .expect("seed telnet extension");
        connection
            .execute(
                "INSERT INTO profile_rlogin_ext (profile_id, legacy_login_mode)
                 VALUES (?1, ?2)",
                ("profile-rlogin", "autoPrompt"),
            )
            .expect("seed rlogin extension");

        let mut stmt = connection.prepare(LIST_SQL).expect("prepare list sql");
        let rows = stmt
            .query_map([], super::super::repository_mapper::map_connection_node)
            .expect("run list query");
        let nodes = rows
            .collect::<std::result::Result<Vec<_>, _>>()
            .expect("collect list rows");

        let telnet = nodes
            .iter()
            .find_map(|node| match node {
                ConnectionNodeDto::Config(config) if config.id == "node-telnet" => Some(config),
                _ => None,
            })
            .expect("expected telnet config row");
        assert!(matches!(
            telnet.legacy_login_mode,
            crate::types::LegacyLoginMode::AutoPrompt
        ));

        let rlogin = nodes
            .iter()
            .find_map(|node| match node {
                ConnectionNodeDto::Config(config) if config.id == "node-rlogin" => Some(config),
                _ => None,
            })
            .expect("expected rlogin config row");
        assert!(matches!(
            rlogin.legacy_login_mode,
            crate::types::LegacyLoginMode::AutoPrompt
        ));
    }

    #[test]
    fn list_sql_keeps_serial_baud_rate_over_65535() {
        let connection = Connection::open_in_memory().expect("open in-memory sqlite");
        connection
            .execute_batch(SCHEMA_SQL)
            .expect("initialize schema");

        connection
            .execute(
                "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
                 VALUES (?1, 'config', NULL, ?2, 0, ?3, ?4)",
                ("node-serial", "serial-config", 1_i64, 1_i64),
            )
            .expect("seed serial config node");
        connection
            .execute(
                "INSERT INTO connection_profiles (profile_id, node_id, protocol, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-serial", "node-serial", "serial", 1_i64, 1_i64),
            )
            .expect("seed serial profile");
        connection
            .execute(
                "INSERT INTO profile_common (profile_id, host, port, username, remark)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                ("profile-serial", "COM3", 115200_i64, "", ""),
            )
            .expect("seed serial profile common");

        let mut stmt = connection.prepare(LIST_SQL).expect("prepare list sql");
        let rows = stmt
            .query_map([], super::super::repository_mapper::map_connection_node)
            .expect("run list query");
        let nodes = rows
            .collect::<std::result::Result<Vec<_>, _>>()
            .expect("collect list rows");
        let serial = nodes
            .into_iter()
            .find_map(|node| match node {
                ConnectionNodeDto::Config(config) if config.id == "node-serial" => Some(config),
                _ => None,
            })
            .expect("expected serial config row");
        assert_eq!(serial.port, 115200);
    }
}
