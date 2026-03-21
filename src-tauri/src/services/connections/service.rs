//! Connection service layer.

use rusqlite::params;
use uuid::Uuid;

use crate::db;
use crate::errors::{AppError, Result};
use crate::infrastructure::connections::ConnectionRepository;
use crate::security::secrets;
use crate::types::{
    AuthPolicy, ConnectionConfigDraftDto, ConnectionConfigNodeDto, ConnectionExportPayloadDto,
    ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto, ConnectionProtocol,
    CreateConfigRequest, CreateFolderRequest, CreateProfileRequest, EndpointProfile,
    ImportConnectionsRequest, MoshProtocolExtension, ProfileCommon, ProfileSecretPayloadDto,
    ProtocolExtension, RdpProtocolExtension, RecentConnectionDto, RetryPolicy, SecretRefs,
    SecurityPolicy, SerialProtocolExtension, SshProtocolExtension, TerminalPolicy, TransportPolicy,
    UpdateConfigRequest, UpdateFolderRequest, UpdateProfileRequest, VncProtocolExtension,
    WorkspaceConnectionTreeNode,
};

#[derive(Debug, Clone)]
pub struct ConnectionService {
    repo: ConnectionRepository,
}

const PROFILE_QUERY_SQL: &str = "
SELECT
    p.profile_id, p.node_id, n.name, n.parent_id, p.protocol, p.created_at, p.updated_at,
    pc.host, pc.port, pc.username, pc.remark,
    tp.proxy_type, tp.proxy_host, tp.proxy_port, tp.proxy_username, tp.keepalive_seconds,
    tp.retry_max_attempts, tp.retry_backoff_base_ms, tp.retry_backoff_max_ms,
    tp.transport_priority, tp.quic_enabled, tp.nat_mode, tp.stun_servers, tp.turn_servers,
    tp.relay_endpoint, tp.proxy_secret_ref, tp.relay_token_secret_ref,
    sp.strict_remote_identity, sp.tls_mode, sp.tls_server_name,
    tm.terminal_encoding, tm.terminal_type, tm.startup_command,
    ap.auth_mode, ap.password_secret_ref, ap.private_key_secret_ref, ap.private_key_passphrase_secret_ref,
    se.agent_forward, se.compression, se.x11_forward,
    me.ssh_port, me.predict_mode, me.server_command, me.udp_port_range,
    sre.data_bits, sre.stop_bits, sre.parity, sre.flow_control, sre.local_echo, sre.rts_on_connect, sre.dtr_on_connect,
    re.resolution, re.fullscreen, re.map_clipboard, re.local_drives, re.smart_acceleration, re.domain, re.color_depth, re.audio_mode, re.admin_mode,
    COALESCE(ve.schema_version, 2), COALESCE(ve.labels_json, '[]'), COALESCE(ve.view_only, 0),
    COALESCE(ve.shared_session, 1), COALESCE(ve.fullscreen, 0), COALESCE(ve.map_clipboard, 1),
    COALESCE(ve.picture_quality, 'auto'), COALESCE(ve.scaling_mode, 'fit'),
    COALESCE(ve.preserve_aspect_ratio, 1), COALESCE(ve.key_passthrough, 1),
    COALESCE(ve.preferred_encoding, 'auto'), COALESCE(ve.color_level, 'full'),
    COALESCE(ve.compression_level, 6), COALESCE(ve.quality_level, 6), COALESCE(ve.cursor_mode, 'remote'),
    COALESCE(ve.auth_mode, 'auto'), COALESCE(ve.encryption_policy, 'serverChoice'),
    COALESCE(ve.tls_server_name, ''), COALESCE(ve.advanced_options_json, '{}')
FROM connection_profiles p
INNER JOIN connection_nodes n ON n.id = p.node_id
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
";

impl ConnectionService {
    pub fn new() -> Self {
        Self {
            repo: ConnectionRepository::new(),
        }
    }

    #[must_use]
    pub fn repository(&self) -> &ConnectionRepository {
        &self.repo
    }

    pub fn list(&self) -> Result<Vec<ConnectionNodeDto>> {
        let nodes = self.repo.list()?;
        self.hydrate_nodes_secrets(nodes)
    }

    pub fn list_profiles(&self) -> Result<Vec<ConnectionProfileDto>> {
        db::query_list(PROFILE_QUERY_SQL, [], map_profile_row)
    }

    pub fn get(&self, id: &str) -> Result<ConnectionNodeDto> {
        self.hydrate_node_secrets(self.repo.get(id)?)
    }

    pub fn get_profile(&self, id: &str) -> Result<ConnectionProfileDto> {
        db::query_optional(
            &format!("{PROFILE_QUERY_SQL} WHERE p.node_id = ?1"),
            params![id],
            map_profile_row,
        )?
        .ok_or_else(|| AppError::ConnectionNodeNotFound(id.to_string()))
    }

    pub fn export(&self) -> Result<ConnectionExportPayloadDto> {
        Ok(ConnectionExportPayloadDto {
            version: 1,
            exported_at: crate::utils::unix_timestamp_ms().min(i64::MAX as u64) as i64,
            nodes: self.list()?,
        })
    }

    pub fn tree(&self) -> Result<Vec<WorkspaceConnectionTreeNode>> {
        self.repo.tree()
    }

    pub fn recent(&self, limit: usize) -> Result<Vec<RecentConnectionDto>> {
        self.repo.recent(limit)
    }

    pub fn record_history(&self, connection_id: &str) -> Result<RecentConnectionDto> {
        self.repo.record_history(connection_id)
    }

    pub fn delete_history_item(&self, connection_id: &str) -> Result<()> {
        self.repo.delete_history_item(connection_id)
    }

    pub fn clear_history(&self) -> Result<()> {
        self.repo.clear_history()
    }

    pub fn create_folder(&self, req: CreateFolderRequest) -> Result<ConnectionFolderNodeDto> {
        if let Some(parent_id) = &req.parent_id {
            self.ensure_folder_parent(parent_id)?;
        }
        self.repo.create_folder(req)
    }

    pub fn update_folder(
        &self,
        id: &str,
        req: UpdateFolderRequest,
    ) -> Result<ConnectionFolderNodeDto> {
        self.repo.update_folder(id, req)
    }

    pub fn create_config(&self, req: CreateConfigRequest) -> Result<ConnectionConfigNodeDto> {
        if let Some(parent_id) = &req.parent_id {
            self.ensure_folder_parent(parent_id)?;
        }
        let created = self.repo.create_config(req)?;
        self.sync_profile_from_config(&created)?;
        self.get_runtime_config(&created.id)
    }

    pub fn update_config(
        &self,
        id: &str,
        req: UpdateConfigRequest,
    ) -> Result<ConnectionConfigNodeDto> {
        let updated = self.repo.update_config(id, req)?;
        self.sync_profile_from_config(&updated)?;
        self.get_runtime_config(id)
    }

    pub fn create_profile(&self, req: CreateProfileRequest) -> Result<ConnectionProfileDto> {
        if let Some(parent_id) = &req.parent_id {
            self.ensure_folder_parent(parent_id)?;
        }
        let draft = self.profile_to_draft(&req.profile, req.secret_payload.as_ref())?;
        let created = self.repo.create_config(CreateConfigRequest {
            parent_id: req.parent_id,
            draft,
        })?;
        self.sync_profile_from_config(&created)?;
        self.get_profile(&created.id)
    }

    pub fn update_profile(
        &self,
        id: &str,
        req: UpdateProfileRequest,
    ) -> Result<ConnectionProfileDto> {
        let draft = self.profile_to_draft(&req.profile, req.secret_payload.as_ref())?;
        let updated = self.repo.update_config(id, UpdateConfigRequest { draft })?;
        self.sync_profile_from_config(&updated)?;
        self.get_profile(id)
    }

    pub fn get_runtime_config(&self, id: &str) -> Result<ConnectionConfigNodeDto> {
        let node = self.repo.get(id)?;
        match node {
            ConnectionNodeDto::Config(config) => self.hydrate_config_secrets(config),
            ConnectionNodeDto::Folder(_) => Err(AppError::Other(format!(
                "Connection runtime config only supports config node: {id}"
            ))),
        }
    }

    pub fn delete_node(&self, id: &str) -> Result<()> {
        self.repo.delete_node(id)
    }

    pub fn replace_all(&self, req: ImportConnectionsRequest) -> Result<Vec<ConnectionNodeDto>> {
        let nodes = self.repo.replace_all(req)?;
        for node in &nodes {
            if let ConnectionNodeDto::Config(config) = node {
                self.sync_profile_from_config(config)?;
            }
        }
        self.repo.list()
    }

    fn ensure_folder_parent(&self, parent_id: &str) -> Result<()> {
        match self.hydrate_node_secrets(self.repo.get(parent_id)?)? {
            ConnectionNodeDto::Folder(_) => Ok(()),
            ConnectionNodeDto::Config(_) => Err(AppError::Other(format!(
                "Parent must be a folder: {parent_id}"
            ))),
        }
    }

    fn hydrate_nodes_secrets(
        &self,
        nodes: Vec<ConnectionNodeDto>,
    ) -> Result<Vec<ConnectionNodeDto>> {
        let mut hydrated = Vec::with_capacity(nodes.len());
        for node in nodes {
            hydrated.push(self.hydrate_node_secrets(node)?);
        }
        Ok(hydrated)
    }

    fn hydrate_node_secrets(&self, node: ConnectionNodeDto) -> Result<ConnectionNodeDto> {
        match node {
            ConnectionNodeDto::Config(config) => Ok(ConnectionNodeDto::Config(
                self.hydrate_config_secrets(config)?,
            )),
            folder => Ok(folder),
        }
    }

    fn profile_to_draft(
        &self,
        profile: &ConnectionProfileDto,
        secret_payload: Option<&ProfileSecretPayloadDto>,
    ) -> Result<ConnectionConfigDraftDto> {
        let password = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.password.clone()),
            profile.auth.password_secret_ref.as_deref(),
        )?;
        let private_key = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.private_key.clone()),
            profile.auth.private_key_secret_ref.as_deref(),
        )?;
        let private_key_passphrase = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.private_key_passphrase.clone()),
            profile.auth.private_key_passphrase_secret_ref.as_deref(),
        )?;
        let proxy_password = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.proxy_password.clone()),
            profile.secret_refs.proxy_password_secret_ref.as_deref(),
        )?;
        let relay_token = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.relay_token.clone()),
            profile.secret_refs.relay_token_secret_ref.as_deref(),
        )?;

        let mut draft = ConnectionConfigDraftDto {
            name: if profile.name.trim().is_empty() {
                format!(
                    "{}:{} {}",
                    profile.common.endpoint.host,
                    profile.common.endpoint.port,
                    protocol_label(profile.protocol)
                )
            } else {
                profile.name.clone()
            },
            protocol: profile.protocol,
            host: profile.common.endpoint.host.clone(),
            port: profile.common.endpoint.port,
            remark: profile.common.remark.clone(),
            ssh_auth_mode: profile.auth.auth_mode,
            username: profile.common.endpoint.username.clone(),
            password,
            private_key,
            private_key_passphrase,
            terminal_encoding: profile.terminal.terminal_encoding.clone(),
            terminal_type: profile.terminal.terminal_type.clone(),
            startup_command: profile.terminal.startup_command.clone(),
            proxy_type: profile.transport.proxy_type.clone(),
            proxy_host: profile.transport.proxy_host.clone(),
            proxy_port: profile.transport.proxy_port,
            proxy_username: profile.transport.proxy_username.clone(),
            proxy_password,
            tunnel_enabled: false,
            tunnel_host: String::new(),
            tunnel_port: 22,
            rdp_resolution: "1920x1080".to_string(),
            rdp_fullscreen: false,
            rdp_map_clipboard: true,
            rdp_local_drives: false,
            rdp_smart_acceleration: true,
            ssh_agent_forward: false,
            ssh_compression: false,
            ssh_strict_host_key: profile.security.strict_remote_identity,
            ssh_x11_forward: false,
            ssh_keepalive_seconds: profile.transport.keepalive_seconds,
            mosh_ssh_port: 22,
            mosh_predict_mode: "adaptive".to_string(),
            mosh_server_command: String::new(),
            mosh_udp_port_range: String::new(),
            serial_data_bits: 8,
            serial_stop_bits: "1".to_string(),
            serial_parity: "none".to_string(),
            serial_flow_control: "none".to_string(),
            serial_local_echo: false,
            serial_rts_on_connect: true,
            serial_dtr_on_connect: true,
            rdp_domain: String::new(),
            rdp_color_depth: "32".to_string(),
            rdp_audio_mode: "redirect".to_string(),
            rdp_admin_mode: false,
            vnc_schema_version: 2,
            vnc_labels: Vec::new(),
            vnc_view_only: false,
            vnc_shared_session: true,
            vnc_fullscreen: false,
            vnc_map_clipboard: true,
            vnc_picture_quality: "auto".to_string(),
            vnc_scaling_mode: "fit".to_string(),
            vnc_preserve_aspect_ratio: true,
            vnc_key_passthrough: true,
            vnc_preferred_encoding: "auto".to_string(),
            vnc_color_level: "full".to_string(),
            vnc_compression_level: 6,
            vnc_quality_level: 6,
            vnc_cursor_mode: "remote".to_string(),
            vnc_tls_mode: profile.security.tls_mode.clone(),
            vnc_tls_server_name: profile.security.tls_server_name.clone(),
            vnc_auth_mode: "auto".to_string(),
            vnc_encryption_policy: "serverChoice".to_string(),
            vnc_advanced_options: std::collections::BTreeMap::new(),
            transport_priority: profile.transport.transport_priority.clone(),
            quic_enabled: profile.transport.quic_enabled,
            nat_mode: profile.transport.nat_mode.clone(),
            stun_servers: profile.transport.stun_servers.clone(),
            turn_servers: profile.transport.turn_servers.clone(),
            relay_endpoint: profile.transport.relay_endpoint.clone(),
            relay_token,
        };

        match &profile.extension {
            ProtocolExtension::Ssh(ext) => {
                draft.ssh_agent_forward = ext.agent_forward;
                draft.ssh_compression = ext.compression;
                draft.ssh_x11_forward = ext.x11_forward;
            }
            ProtocolExtension::Mosh(ext) => {
                draft.mosh_ssh_port = ext.ssh_port;
                draft.mosh_predict_mode = ext.predict_mode.clone();
                draft.mosh_server_command = ext.server_command.clone();
                draft.mosh_udp_port_range = ext.udp_port_range.clone();
            }
            ProtocolExtension::Telnet | ProtocolExtension::Rlogin => {}
            ProtocolExtension::Serial(ext) => {
                draft.serial_data_bits = ext.data_bits;
                draft.serial_stop_bits = ext.stop_bits.clone();
                draft.serial_parity = ext.parity.clone();
                draft.serial_flow_control = ext.flow_control.clone();
                draft.serial_local_echo = ext.local_echo;
                draft.serial_rts_on_connect = ext.rts_on_connect;
                draft.serial_dtr_on_connect = ext.dtr_on_connect;
            }
            ProtocolExtension::Rdp(ext) => {
                draft.rdp_resolution = ext.resolution.clone();
                draft.rdp_fullscreen = ext.fullscreen;
                draft.rdp_map_clipboard = ext.map_clipboard;
                draft.rdp_local_drives = ext.local_drives;
                draft.rdp_smart_acceleration = ext.smart_acceleration;
                draft.rdp_domain = ext.domain.clone();
                draft.rdp_color_depth = ext.color_depth.clone();
                draft.rdp_audio_mode = ext.audio_mode.clone();
                draft.rdp_admin_mode = ext.admin_mode;
            }
            ProtocolExtension::Vnc(ext) => {
                draft.vnc_schema_version = ext.schema_version;
                draft.vnc_labels = ext.labels.clone();
                draft.vnc_view_only = ext.view_only;
                draft.vnc_shared_session = ext.shared_session;
                draft.vnc_fullscreen = ext.fullscreen;
                draft.vnc_map_clipboard = ext.map_clipboard;
                draft.vnc_picture_quality = ext.picture_quality.clone();
                draft.vnc_scaling_mode = ext.scaling_mode.clone();
                draft.vnc_preserve_aspect_ratio = ext.preserve_aspect_ratio;
                draft.vnc_key_passthrough = ext.key_passthrough;
                draft.vnc_preferred_encoding = ext.preferred_encoding.clone();
                draft.vnc_color_level = ext.color_level.clone();
                draft.vnc_compression_level = ext.compression_level;
                draft.vnc_quality_level = ext.quality_level;
                draft.vnc_cursor_mode = ext.cursor_mode.clone();
                draft.vnc_auth_mode = ext.auth_mode.clone();
                draft.vnc_encryption_policy = ext.encryption_policy.clone();
                draft.vnc_tls_server_name = ext.tls_server_name.clone();
                draft.vnc_advanced_options = ext.advanced_options.clone();
            }
        }

        Ok(draft)
    }

    fn resolve_secret_for_profile(
        &self,
        payload: Option<String>,
        secret_ref: Option<&str>,
    ) -> Result<String> {
        if let Some(payload) = payload {
            return Ok(payload);
        }
        if let Some(secret_ref) = secret_ref {
            if let Some(value) = load_secret(secret_ref)? {
                return Ok(value);
            }
        }
        Ok(String::new())
    }

    fn hydrate_config_secrets(
        &self,
        mut config: ConnectionConfigNodeDto,
    ) -> Result<ConnectionConfigNodeDto> {
        let refs = self.load_profile_secret_refs(&config.id)?;
        if config.password.trim().is_empty() {
            config.password = load_secret_or_default(refs.password_secret_ref.as_deref())?;
        }
        if config.private_key.trim().is_empty() {
            config.private_key = load_secret_or_default(refs.private_key_secret_ref.as_deref())?;
        }
        if config.private_key_passphrase.trim().is_empty() {
            config.private_key_passphrase =
                load_secret_or_default(refs.private_key_passphrase_secret_ref.as_deref())?;
        }
        if config.proxy_password.trim().is_empty() {
            config.proxy_password =
                load_secret_or_default(refs.proxy_password_secret_ref.as_deref())?;
        }
        if config.relay_token.trim().is_empty() {
            config.relay_token = load_secret_or_default(refs.relay_token_secret_ref.as_deref())?;
        }
        Ok(config)
    }

    fn load_profile_secret_refs(&self, node_id: &str) -> Result<ProfileSecretRefsRow> {
        let row = db::query_optional(
            "SELECT ap.password_secret_ref,
                    ap.private_key_secret_ref,
                    ap.private_key_passphrase_secret_ref,
                    tp.proxy_secret_ref,
                    tp.relay_token_secret_ref
             FROM connection_profiles p
             LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
             LEFT JOIN profile_transport_policy tp ON tp.profile_id = p.profile_id
             WHERE p.node_id = ?1",
            params![node_id],
            |row| {
                Ok(ProfileSecretRefsRow {
                    password_secret_ref: optional_secret_ref(row.get::<_, String>(0)?),
                    private_key_secret_ref: optional_secret_ref(row.get::<_, String>(1)?),
                    private_key_passphrase_secret_ref: optional_secret_ref(
                        row.get::<_, String>(2)?,
                    ),
                    proxy_password_secret_ref: optional_secret_ref(row.get::<_, String>(3)?),
                    relay_token_secret_ref: optional_secret_ref(row.get::<_, String>(4)?),
                })
            },
        )?;
        if let Some(row) = row {
            return Ok(row.with_fallback(node_id));
        }

        Ok(ProfileSecretRefsRow {
            password_secret_ref: Some(format!("{node_id}:password")),
            private_key_secret_ref: Some(format!("{node_id}:private_key")),
            private_key_passphrase_secret_ref: Some(format!("{node_id}:private_key_passphrase")),
            proxy_password_secret_ref: Some(format!("{node_id}:proxy_password")),
            relay_token_secret_ref: Some(format!("{node_id}:relay_token")),
        })
    }

    fn sync_profile_from_config(&self, config: &ConnectionConfigNodeDto) -> Result<()> {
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
                    config.username,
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
                    transport_priority, quic_enabled, nat_mode, stun_servers, turn_servers,
                    relay_endpoint, relay_token_secret_ref
                 ) VALUES (
                    ?1, ?2, ?3, ?4, ?5, ?6, ?7, 3, 500, 5000, ?8, ?9, ?10, ?11, ?12, ?13, ?14
                 )
                 ON CONFLICT(profile_id) DO UPDATE SET
                    proxy_type = excluded.proxy_type,
                    proxy_host = excluded.proxy_host,
                    proxy_port = excluded.proxy_port,
                    proxy_username = excluded.proxy_username,
                    proxy_secret_ref = excluded.proxy_secret_ref,
                    keepalive_seconds = excluded.keepalive_seconds,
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
                "INSERT INTO profile_security_policy (profile_id, strict_remote_identity, tls_mode, tls_server_name)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(profile_id) DO UPDATE SET
                    strict_remote_identity = excluded.strict_remote_identity,
                    tls_mode = excluded.tls_mode,
                    tls_server_name = excluded.tls_server_name",
                params![
                    profile_id,
                    bool_to_int(config.ssh_strict_host_key),
                    config.vnc_tls_mode,
                    config.vnc_tls_server_name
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
                "DELETE FROM profile_serial_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_rdp_ext WHERE profile_id = ?1",
                params![profile_id.clone()],
            )?;
            db::tx_execute(
                tx,
                "DELETE FROM profile_vnc_ext WHERE profile_id = ?1",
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
                        "INSERT INTO profile_rdp_ext (
                           profile_id, resolution, fullscreen, map_clipboard, local_drives, smart_acceleration,
                           domain, color_depth, audio_mode, admin_mode
                         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                        params![
                            profile_id,
                            config.rdp_resolution,
                            bool_to_int(config.rdp_fullscreen),
                            bool_to_int(config.rdp_map_clipboard),
                            bool_to_int(config.rdp_local_drives),
                            bool_to_int(config.rdp_smart_acceleration),
                            config.rdp_domain,
                            config.rdp_color_depth,
                            config.rdp_audio_mode,
                            bool_to_int(config.rdp_admin_mode),
                        ],
                    )?;
                }
                ConnectionProtocol::Vnc => {
                    let vnc_labels_json = serde_json::to_string(&config.vnc_labels)
                        .unwrap_or_else(|_| "[]".to_string());
                    let vnc_advanced_options_json =
                        serde_json::to_string(&config.vnc_advanced_options)
                            .unwrap_or_else(|_| "{}".to_string());
                    db::tx_execute(
                        tx,
                        "INSERT INTO profile_vnc_ext (
                            profile_id, schema_version, labels_json, view_only, shared_session, fullscreen,
                            map_clipboard, picture_quality, scaling_mode, preserve_aspect_ratio, key_passthrough,
                            preferred_encoding, color_level, compression_level, quality_level, cursor_mode,
                            auth_mode, encryption_policy, tls_server_name, advanced_options_json
                         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
                        params![
                            profile_id,
                            config.vnc_schema_version,
                            vnc_labels_json,
                            bool_to_int(config.vnc_view_only),
                            bool_to_int(config.vnc_shared_session),
                            bool_to_int(config.vnc_fullscreen),
                            bool_to_int(config.vnc_map_clipboard),
                            config.vnc_picture_quality,
                            config.vnc_scaling_mode,
                            bool_to_int(config.vnc_preserve_aspect_ratio),
                            bool_to_int(config.vnc_key_passthrough),
                            config.vnc_preferred_encoding,
                            config.vnc_color_level,
                            config.vnc_compression_level,
                            config.vnc_quality_level,
                            config.vnc_cursor_mode,
                            config.vnc_auth_mode,
                            config.vnc_encryption_policy,
                            config.vnc_tls_server_name,
                            vnc_advanced_options_json
                        ],
                    )?;
                }
                ConnectionProtocol::Telnet | ConnectionProtocol::Rlogin => {}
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

#[derive(Debug, Clone)]
struct ProfileSecretRefsRow {
    password_secret_ref: Option<String>,
    private_key_secret_ref: Option<String>,
    private_key_passphrase_secret_ref: Option<String>,
    proxy_password_secret_ref: Option<String>,
    relay_token_secret_ref: Option<String>,
}

impl ProfileSecretRefsRow {
    fn with_fallback(mut self, node_id: &str) -> Self {
        if self.password_secret_ref.is_none() {
            self.password_secret_ref = Some(format!("{node_id}:password"));
        }
        if self.private_key_secret_ref.is_none() {
            self.private_key_secret_ref = Some(format!("{node_id}:private_key"));
        }
        if self.private_key_passphrase_secret_ref.is_none() {
            self.private_key_passphrase_secret_ref =
                Some(format!("{node_id}:private_key_passphrase"));
        }
        if self.proxy_password_secret_ref.is_none() {
            self.proxy_password_secret_ref = Some(format!("{node_id}:proxy_password"));
        }
        if self.relay_token_secret_ref.is_none() {
            self.relay_token_secret_ref = Some(format!("{node_id}:relay_token"));
        }
        self
    }
}

fn map_profile_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ConnectionProfileDto> {
    let protocol = protocol_from_str(row.get::<_, String>(4)?.as_str())?;
    let extension = match protocol {
        ConnectionProtocol::Ssh => ProtocolExtension::Ssh(SshProtocolExtension {
            agent_forward: int_to_bool(row.get::<_, i64>(37)?),
            compression: int_to_bool(row.get::<_, i64>(38)?),
            x11_forward: int_to_bool(row.get::<_, i64>(39)?),
        }),
        ConnectionProtocol::Mosh => ProtocolExtension::Mosh(MoshProtocolExtension {
            ssh_port: row.get(40)?,
            predict_mode: row.get(41)?,
            server_command: row.get(42)?,
            udp_port_range: row.get(43)?,
        }),
        ConnectionProtocol::Telnet => ProtocolExtension::Telnet,
        ConnectionProtocol::Rlogin => ProtocolExtension::Rlogin,
        ConnectionProtocol::Serial => ProtocolExtension::Serial(SerialProtocolExtension {
            data_bits: row.get(44)?,
            stop_bits: row.get(45)?,
            parity: row.get(46)?,
            flow_control: row.get(47)?,
            local_echo: int_to_bool(row.get::<_, i64>(48)?),
            rts_on_connect: int_to_bool(row.get::<_, i64>(49)?),
            dtr_on_connect: int_to_bool(row.get::<_, i64>(50)?),
        }),
        ConnectionProtocol::Rdp => ProtocolExtension::Rdp(RdpProtocolExtension {
            resolution: row.get(51)?,
            fullscreen: int_to_bool(row.get::<_, i64>(52)?),
            map_clipboard: int_to_bool(row.get::<_, i64>(53)?),
            local_drives: int_to_bool(row.get::<_, i64>(54)?),
            smart_acceleration: int_to_bool(row.get::<_, i64>(55)?),
            domain: row.get(56)?,
            color_depth: row.get(57)?,
            audio_mode: row.get(58)?,
            admin_mode: int_to_bool(row.get::<_, i64>(59)?),
        }),
        ConnectionProtocol::Vnc => ProtocolExtension::Vnc(VncProtocolExtension {
            schema_version: row.get(60)?,
            labels: parse_labels_json(row.get(61)?),
            view_only: int_to_bool(row.get::<_, i64>(62)?),
            shared_session: int_to_bool(row.get::<_, i64>(63)?),
            fullscreen: int_to_bool(row.get::<_, i64>(64)?),
            map_clipboard: int_to_bool(row.get::<_, i64>(65)?),
            picture_quality: row.get(66)?,
            scaling_mode: row.get(67)?,
            preserve_aspect_ratio: int_to_bool(row.get::<_, i64>(68)?),
            key_passthrough: int_to_bool(row.get::<_, i64>(69)?),
            preferred_encoding: row.get(70)?,
            color_level: row.get(71)?,
            compression_level: row.get(72)?,
            quality_level: row.get(73)?,
            cursor_mode: row.get(74)?,
            auth_mode: row.get(75)?,
            encryption_policy: row.get(76)?,
            tls_server_name: row.get(77)?,
            advanced_options: parse_advanced_options_json(row.get(78)?),
        }),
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
        extension,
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

fn parse_labels_json(raw: String) -> Vec<String> {
    let parsed = serde_json::from_str::<Vec<String>>(&raw).unwrap_or_default();
    parsed
        .into_iter()
        .map(|label| label.trim().to_string())
        .filter(|label| !label.is_empty())
        .collect()
}

fn parse_advanced_options_json(raw: String) -> crate::types::VncAdvancedOptionsDto {
    serde_json::from_str::<crate::types::VncAdvancedOptionsDto>(&raw).unwrap_or_default()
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

fn load_secret_or_default(secret_ref: Option<&str>) -> Result<String> {
    if let Some(secret_ref) = secret_ref {
        if let Some(value) = load_secret(secret_ref)? {
            return Ok(value);
        }
    }
    Ok(String::new())
}

fn load_secret(secret_ref: &str) -> Result<Option<String>> {
    let row = db::query_optional(
        "SELECT cipher_text, nonce, algorithm FROM secrets_store WHERE secret_ref = ?1",
        params![secret_ref],
        |row| {
            Ok((
                row.get::<_, Vec<u8>>(0)?,
                row.get::<_, Vec<u8>>(1)?,
                row.get::<_, String>(2)?,
            ))
        },
    )?;
    let Some((cipher_text, nonce, algorithm)) = row else {
        return Ok(None);
    };

    secrets::decrypt_secret(&cipher_text, &nonce, &algorithm)
        .map(Some)
        .map_err(|error| {
            AppError::Database(format!(
                "Decode secret value failed for ref {secret_ref}: {error}"
            ))
        })
}

fn upsert_secret_tx(tx: &db::DbTx<'_>, secret_ref: &str, plain: &str, now: i64) -> Result<()> {
    if plain.trim().is_empty() {
        return Ok(());
    }
    let encrypted = secrets::encrypt_secret(plain)?;

    db::tx_execute(
        tx,
        "INSERT INTO secrets_store (secret_ref, scope, cipher_text, nonce, algorithm, created_at, updated_at)
         VALUES (?1, 'profile', ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT(secret_ref) DO UPDATE SET
            cipher_text = excluded.cipher_text,
            nonce = excluded.nonce,
            algorithm = excluded.algorithm,
            updated_at = excluded.updated_at",
        params![
            secret_ref,
            encrypted.cipher_text,
            encrypted.nonce,
            encrypted.algorithm,
            now
        ],
    )?;
    Ok(())
}

fn bool_to_int(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

fn int_to_bool(value: i64) -> bool {
    value != 0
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

fn protocol_label(protocol: ConnectionProtocol) -> &'static str {
    match protocol {
        ConnectionProtocol::Ssh => "SSH",
        ConnectionProtocol::Mosh => "MOSH",
        ConnectionProtocol::Telnet => "Telnet",
        ConnectionProtocol::Rlogin => "Rlogin",
        ConnectionProtocol::Serial => "Serial",
        ConnectionProtocol::Rdp => "RDP",
        ConnectionProtocol::Vnc => "VNC",
    }
}
