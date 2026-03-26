//! Connection service layer.

#[path = "service_profile_row.rs"]
mod service_profile_row;
#[path = "service_profile_sync.rs"]
mod service_profile_sync;
#[path = "service_secrets.rs"]
mod service_secrets;

use rusqlite::params;

use crate::db;
use crate::errors::{AppError, Result};
use crate::infrastructure::connections::ConnectionRepository;
use crate::types::{
    create_default_vnc_config, ConnectionConfigDraftDto, ConnectionConfigNodeDto,
    ConnectionExportPayloadDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto,
    ConnectionProtocol, CreateConfigRequest, CreateFolderRequest, CreateProfileRequest,
    ImportConnectionsRequest, ProfileSecretPayloadDto, ProtocolExtension, RecentConnectionDto,
    UpdateConfigRequest, UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

use self::service_profile_row::map_profile_row;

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
    wre.display_server, wre.capture_source, wre.video_codec, wre.transport, wre.ws_path, wre.access_token_secret_ref,
    vcfg.params_json, vcfg.secret_refs_json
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
LEFT JOIN profile_webrtc_ext wre ON wre.profile_id = p.profile_id
LEFT JOIN profile_vnc_config vcfg ON vcfg.profile_id = p.profile_id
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
        let webrtc_access_token = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.webrtc_access_token.clone()),
            match profile.extension.as_ref() {
                Some(ProtocolExtension::Webrtc(ext)) => ext.access_token_secret_ref.as_deref(),
                _ => None,
            },
        )?;
        let vnc_password = self.resolve_secret_for_profile(
            secret_payload.and_then(|payload| payload.password.clone()),
            profile.vnc.secret_refs.get("Password").map(String::as_str),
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
            username: if matches!(
                profile.protocol,
                ConnectionProtocol::Vnc | ConnectionProtocol::Webrtc
            ) {
                String::new()
            } else {
                profile.common.endpoint.username.clone()
            },
            password: if matches!(
                profile.protocol,
                ConnectionProtocol::Vnc | ConnectionProtocol::Webrtc
            ) {
                String::new()
            } else {
                password
            },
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
            vnc: if matches!(profile.protocol, ConnectionProtocol::Vnc) {
                profile.vnc.clone()
            } else {
                create_default_vnc_config()
            },
            transport_priority: profile.transport.transport_priority.clone(),
            quic_enabled: profile.transport.quic_enabled,
            nat_mode: profile.transport.nat_mode.clone(),
            stun_servers: profile.transport.stun_servers.clone(),
            turn_servers: profile.transport.turn_servers.clone(),
            relay_endpoint: profile.transport.relay_endpoint.clone(),
            relay_token,
            webrtc_display_server: "GNOME (Wayland)".to_string(),
            webrtc_capture_source: "PipeWire".to_string(),
            webrtc_video_codec: "H264".to_string(),
            webrtc_transport: "WebSocket".to_string(),
            webrtc_ws_path: "/ws/desktop".to_string(),
            webrtc_access_token,
        };

        match profile.extension.as_ref() {
            Some(ProtocolExtension::Ssh(ext)) => {
                draft.ssh_agent_forward = ext.agent_forward;
                draft.ssh_compression = ext.compression;
                draft.ssh_x11_forward = ext.x11_forward;
            }
            Some(ProtocolExtension::Mosh(ext)) => {
                draft.mosh_ssh_port = ext.ssh_port;
                draft.mosh_predict_mode = ext.predict_mode.clone();
                draft.mosh_server_command = ext.server_command.clone();
                draft.mosh_udp_port_range = ext.udp_port_range.clone();
            }
            Some(ProtocolExtension::Telnet | ProtocolExtension::Rlogin) | None => {}
            Some(ProtocolExtension::Serial(ext)) => {
                draft.serial_data_bits = ext.data_bits;
                draft.serial_stop_bits = ext.stop_bits.clone();
                draft.serial_parity = ext.parity.clone();
                draft.serial_flow_control = ext.flow_control.clone();
                draft.serial_local_echo = ext.local_echo;
                draft.serial_rts_on_connect = ext.rts_on_connect;
                draft.serial_dtr_on_connect = ext.dtr_on_connect;
            }
            Some(ProtocolExtension::Rdp(ext)) => {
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
            Some(ProtocolExtension::Webrtc(ext)) => {
                draft.webrtc_display_server = ext.display_server.clone();
                draft.webrtc_capture_source = ext.capture_source.clone();
                draft.webrtc_video_codec = ext.video_codec.clone();
                draft.webrtc_transport = ext.transport.clone();
                draft.webrtc_ws_path = ext.ws_path.clone();
            }
        }

        if matches!(profile.protocol, ConnectionProtocol::Vnc) {
            draft.vnc
                .params
                .insert("Password".to_string(), serde_json::Value::String(vnc_password));
        }

        Ok(draft)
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
        ConnectionProtocol::Webrtc => "WebRTC",
    }
}
