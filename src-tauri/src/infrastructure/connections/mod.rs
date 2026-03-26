//! SQLite-backed connection repository.

#[path = "repository/repository_codec.rs"]
mod repository_codec;
#[path = "repository/repository_draft.rs"]
mod repository_draft;
#[path = "repository/repository_mapper.rs"]
mod repository_mapper;
#[path = "repository/repository_sql.rs"]
mod repository_sql;
#[path = "repository/repository_tree.rs"]
mod repository_tree;

use rusqlite::params;

use crate::db;
use crate::errors::{AppError, Result};
use crate::types::{
    ConnectionConfigNodeDto, ConnectionExportPayloadDto, ConnectionFolderNodeDto,
    ConnectionNodeDto, ConnectionNodeKind, CreateConfigRequest, CreateFolderRequest,
    ImportConnectionsRequest, RecentConnectionDto, UpdateConfigRequest, UpdateFolderRequest,
    WorkspaceConnectionTreeNode,
};
use crate::utils;

use self::repository_codec::{protocol_from_str, protocol_to_str};
use self::repository_draft::normalize_draft;
use self::repository_mapper::map_connection_node;
use self::repository_sql::{
    insert_config_node_row, insert_imported_config_row, insert_imported_folder_row,
    update_config_node_row, GET_BY_ID_SQL, LIST_SQL,
};
use self::repository_tree::build_workspace_tree;

#[derive(Debug, Clone, Default)]
pub struct ConnectionRepository;

impl ConnectionRepository {
    pub fn new() -> Self {
        Self
    }

    pub fn list(&self) -> Result<Vec<ConnectionNodeDto>> {
        db::query_list(LIST_SQL, [], map_connection_node)
    }

    pub fn export(&self) -> Result<ConnectionExportPayloadDto> {
        Ok(ConnectionExportPayloadDto {
            version: 1,
            exported_at: utils::unix_timestamp_ms().min(i64::MAX as u64) as i64,
            nodes: self.list()?,
        })
    }

    pub fn get(&self, id: &str) -> Result<ConnectionNodeDto> {
        db::query_optional(GET_BY_ID_SQL, params![id], map_connection_node)?
            .ok_or_else(|| AppError::ConnectionNodeNotFound(id.to_string()))
    }

    pub fn create_folder(&self, req: CreateFolderRequest) -> Result<ConnectionFolderNodeDto> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        let node = ConnectionFolderNodeDto {
            id: utils::generate_id(),
            kind: ConnectionNodeKind::Folder,
            parent_id: req.parent_id,
            name: req.name.trim().to_string(),
            created_at: now,
            updated_at: now,
        };

        db::execute(
            "INSERT INTO connection_nodes (id, kind, parent_id, name, sort_order, created_at, updated_at)
             VALUES (?1, 'folder', ?2, ?3, 0, ?4, ?5)",
            params![node.id, node.parent_id, node.name, node.created_at, node.updated_at],
        )?;

        Ok(node)
    }

    pub fn update_folder(
        &self,
        id: &str,
        req: UpdateFolderRequest,
    ) -> Result<ConnectionFolderNodeDto> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        let updated = db::execute(
            "UPDATE connection_nodes
             SET name = ?1, updated_at = ?2
             WHERE id = ?3 AND kind = 'folder'",
            params![req.name.trim(), now, id],
        )?;

        if updated == 0 {
            return Err(AppError::ConnectionNodeNotFound(id.to_string()));
        }

        match self.get(id)? {
            ConnectionNodeDto::Folder(folder) => Ok(folder),
            _ => Err(AppError::ConnectionNodeNotFound(id.to_string())),
        }
    }

    pub fn create_config(&self, req: CreateConfigRequest) -> Result<ConnectionConfigNodeDto> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        let node_id = utils::generate_id();
        let draft = normalize_draft(req.draft);
        let parent_id = req.parent_id.clone();

        db::with_tx(|tx| {
            insert_config_node_row(tx, &node_id, req.parent_id.as_deref(), &draft.name, now)?;
            Ok(())
        })?;

        Ok(config_node_from_draft(node_id, parent_id, now, now, draft))
    }

    pub fn update_config(
        &self,
        id: &str,
        req: UpdateConfigRequest,
    ) -> Result<ConnectionConfigNodeDto> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        let draft = normalize_draft(req.draft);
        let existing = db::query_optional(
            "SELECT parent_id, created_at
             FROM connection_nodes
             WHERE id = ?1 AND kind = 'config'",
            params![id],
            |row| Ok((row.get::<_, Option<String>>(0)?, row.get::<_, i64>(1)?)),
        )?
        .ok_or_else(|| AppError::ConnectionNodeNotFound(id.to_string()))?;

        db::with_tx(|tx| {
            update_config_node_row(tx, id, &draft.name, now)?;
            Ok(())
        })?;

        Ok(config_node_from_draft(
            id.to_string(),
            existing.0,
            existing.1,
            now,
            draft,
        ))
    }

    pub fn delete_node(&self, id: &str) -> Result<()> {
        let affected = db::execute("DELETE FROM connection_nodes WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(AppError::ConnectionNodeNotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn replace_all(&self, req: ImportConnectionsRequest) -> Result<Vec<ConnectionNodeDto>> {
        let nodes = req.nodes;
        db::with_tx(|tx| {
            db::tx_execute(tx, "DELETE FROM secrets_store WHERE scope = 'profile'", [])?;
            db::tx_execute(tx, "DELETE FROM connection_nodes", [])?;

            for node in &nodes {
                match node {
                    ConnectionNodeDto::Folder(folder) => insert_imported_folder_row(tx, folder)?,
                    ConnectionNodeDto::Config(config) => {
                        insert_imported_config_row(tx, config)?;
                    }
                }
            }
            Ok(())
        })?;

        Ok(nodes)
    }

    pub fn tree(&self) -> Result<Vec<WorkspaceConnectionTreeNode>> {
        Ok(build_workspace_tree(self.list()?))
    }

    pub fn recent(&self, limit: usize) -> Result<Vec<RecentConnectionDto>> {
        db::query_list(
            "SELECT connection_id, connection_name, protocol, host, port, username, connected_at
             FROM connection_history
             ORDER BY connected_at DESC, history_id DESC
             LIMIT ?1",
            params![limit as i64],
            |row| {
                Ok(RecentConnectionDto {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    protocol: protocol_from_str(row.get_ref(2)?.as_str()?)?,
                    host: row.get(3)?,
                    port: row.get(4)?,
                    username: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
    }

    pub fn record_history(&self, connection_id: &str) -> Result<RecentConnectionDto> {
        let node = self.get(connection_id)?;
        let config = match node {
            ConnectionNodeDto::Config(config) => config,
            ConnectionNodeDto::Folder(_) => {
                return Err(AppError::Other(format!(
                    "Connection history only supports config node: {connection_id}"
                )))
            }
        };

        let connected_at = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;

        db::with_tx(|tx| {
            db::tx_execute(
                tx,
                "DELETE FROM connection_history WHERE connection_name = ?1 AND host = ?2",
                params![config.name, config.host],
            )?;

            db::tx_execute(
                tx,
                "INSERT INTO connection_history (
                    connection_id, connection_name, protocol, host, port, username, connected_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    config.id,
                    config.name,
                    protocol_to_str(config.protocol),
                    config.host,
                    config.port,
                    config.username,
                    connected_at,
                ],
            )?;

            db::tx_execute(
                tx,
                "DELETE FROM connection_history
                 WHERE history_id NOT IN (
                   SELECT history_id FROM connection_history
                   ORDER BY connected_at DESC, history_id DESC
                   LIMIT 10
                 )",
                [],
            )?;

            Ok(())
        })?;

        Ok(RecentConnectionDto {
            id: config.id,
            name: config.name,
            protocol: config.protocol,
            host: config.host,
            port: config.port,
            username: config.username,
            updated_at: connected_at,
        })
    }

    pub fn delete_history_item(&self, connection_id: &str) -> Result<()> {
        let affected = db::execute(
            "DELETE FROM connection_history WHERE connection_id = ?1",
            params![connection_id],
        )?;
        if affected == 0 {
            return Err(AppError::ConnectionNodeNotFound(connection_id.to_string()));
        }
        Ok(())
    }

    pub fn clear_history(&self) -> Result<()> {
        db::execute("DELETE FROM connection_history", [])?;
        Ok(())
    }
}

fn config_node_from_draft(
    id: String,
    parent_id: Option<String>,
    created_at: i64,
    updated_at: i64,
    draft: crate::types::ConnectionConfigDraftDto,
) -> ConnectionConfigNodeDto {
    ConnectionConfigNodeDto {
        id,
        kind: ConnectionNodeKind::Config,
        parent_id,
        name: draft.name,
        created_at,
        updated_at,
        protocol: draft.protocol,
        host: draft.host,
        port: draft.port,
        remark: draft.remark,
        ssh_auth_mode: draft.ssh_auth_mode,
        username: draft.username,
        password: draft.password,
        private_key: draft.private_key,
        private_key_passphrase: draft.private_key_passphrase,
        terminal_encoding: draft.terminal_encoding,
        terminal_type: draft.terminal_type,
        startup_command: draft.startup_command,
        proxy_type: draft.proxy_type,
        proxy_host: draft.proxy_host,
        proxy_port: draft.proxy_port,
        proxy_username: draft.proxy_username,
        proxy_password: draft.proxy_password,
        tunnel_enabled: draft.tunnel_enabled,
        tunnel_host: draft.tunnel_host,
        tunnel_port: draft.tunnel_port,
        rdp_resolution: draft.rdp_resolution,
        rdp_fullscreen: draft.rdp_fullscreen,
        rdp_map_clipboard: draft.rdp_map_clipboard,
        rdp_local_drives: draft.rdp_local_drives,
        rdp_smart_acceleration: draft.rdp_smart_acceleration,
        ssh_agent_forward: draft.ssh_agent_forward,
        ssh_compression: draft.ssh_compression,
        ssh_strict_host_key: draft.ssh_strict_host_key,
        ssh_x11_forward: draft.ssh_x11_forward,
        ssh_keepalive_seconds: draft.ssh_keepalive_seconds,
        mosh_ssh_port: draft.mosh_ssh_port,
        mosh_predict_mode: draft.mosh_predict_mode,
        mosh_server_command: draft.mosh_server_command,
        mosh_udp_port_range: draft.mosh_udp_port_range,
        serial_data_bits: draft.serial_data_bits,
        serial_stop_bits: draft.serial_stop_bits,
        serial_parity: draft.serial_parity,
        serial_flow_control: draft.serial_flow_control,
        serial_local_echo: draft.serial_local_echo,
        serial_rts_on_connect: draft.serial_rts_on_connect,
        serial_dtr_on_connect: draft.serial_dtr_on_connect,
        rdp_domain: draft.rdp_domain,
        rdp_color_depth: draft.rdp_color_depth,
        rdp_audio_mode: draft.rdp_audio_mode,
        rdp_admin_mode: draft.rdp_admin_mode,
        vnc_labels: draft.vnc_labels,
        vnc_auth_mode: draft.vnc_auth_mode,
        vnc_security_policy: draft.vnc_security_policy,
        vnc_launch_window_mode: draft.vnc_launch_window_mode,
        vnc_scaling_mode: draft.vnc_scaling_mode,
        vnc_scale_percent: draft.vnc_scale_percent,
        vnc_preserve_aspect_ratio: draft.vnc_preserve_aspect_ratio,
        vnc_key_passthrough: draft.vnc_key_passthrough,
        vnc_cursor_mode: draft.vnc_cursor_mode,
        vnc_session_preset: draft.vnc_session_preset,
        vnc_target_fps: draft.vnc_target_fps,
        vnc_bandwidth_mode: draft.vnc_bandwidth_mode,
        vnc_bandwidth_limit_kib: draft.vnc_bandwidth_limit_kib,
        vnc_preferred_encoding: draft.vnc_preferred_encoding,
        vnc_color_level: draft.vnc_color_level,
        vnc_compression_level: draft.vnc_compression_level,
        vnc_quality_level: draft.vnc_quality_level,
        vnc_view_only: draft.vnc_view_only,
        vnc_shared_session: draft.vnc_shared_session,
        vnc_map_clipboard: draft.vnc_map_clipboard,
        vnc_tls_server_name: draft.vnc_tls_server_name,
        transport_priority: draft.transport_priority,
        quic_enabled: draft.quic_enabled,
        nat_mode: draft.nat_mode,
        stun_servers: draft.stun_servers,
        turn_servers: draft.turn_servers,
        relay_endpoint: draft.relay_endpoint,
        relay_token: draft.relay_token,
    }
}
