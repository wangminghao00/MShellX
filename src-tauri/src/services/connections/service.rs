//! Connection service layer.

#[path = "service_capability.rs"]
mod service_capability;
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
    ImportConnectionsRequest, ProfileSecretPayloadDto, ProtocolCapabilityRegistryItemDto,
    ProtocolExtension, RecentConnectionDto, SerialPortItemDto, UpdateConfigRequest,
    UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

use self::service_capability::{build_capability_registry, validate_draft_against_capabilities};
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
    COALESCE(te.legacy_login_mode, re.legacy_login_mode, 'interactive'),
    sre.data_bits, sre.stop_bits, sre.parity, sre.flow_control, sre.local_echo, sre.rts_on_connect, sre.dtr_on_connect,
    rde.domain, rde.admin_mode, rde.backup_targets,
    rds.security_mode, rds.legacy_rdp_security_enabled, rds.tls_validation,
    rdd.resolution, rdd.fullscreen, rdd.dynamic_resize, rdd.color_depth,
    rdg.smart_acceleration, rdg.target_fps,
    rdc.map_clipboard, rdc.local_drives, rdc.printer_redirect, rdc.audio_mode,
    rdh.auto_reconnect, rdh.connect_timeout_ms, rdh.health_check_ms,
    vcfg.params_json, vcfg.secret_refs_json,
    COALESCE(tp.jitter_ratio, 0.15), COALESCE(tp.route_probe_timeout_ms, 2000), COALESCE(tp.route_health_window_ms, 15000),
    COALESCE(tnp.tunnel_enabled, 0), COALESCE(tnp.tunnel_host, ''), COALESCE(tnp.tunnel_port, 22)
FROM connection_profiles p
INNER JOIN connection_nodes n ON n.id = p.node_id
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
        let nodes = self.repo.list().map_err(|error| {
            log_connections_error("list", "repo.list", None, &error);
            error
        })?;
        self.hydrate_nodes_secrets(nodes).map_err(|error| {
            log_connections_error("list", "hydrate_nodes_secrets", None, &error);
            error
        })
    }

    pub fn list_profiles(&self) -> Result<Vec<ConnectionProfileDto>> {
        db::query_list(PROFILE_QUERY_SQL, [], map_profile_row)
    }

    pub fn get(&self, id: &str) -> Result<ConnectionNodeDto> {
        let node = self.repo.get(id).map_err(|error| {
            log_connections_error("get", "repo.get", Some(id), &error);
            error
        })?;
        self.hydrate_node_secrets(node).map_err(|error| {
            log_connections_error("get", "hydrate_node_secrets", Some(id), &error);
            error
        })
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
            version: 3,
            exported_at: crate::utils::unix_timestamp_ms().min(i64::MAX as u64) as i64,
            nodes: self.list()?,
            profiles: self.list_profiles()?,
        })
    }

    pub fn capabilities_registry(&self) -> Vec<ProtocolCapabilityRegistryItemDto> {
        build_capability_registry()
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

    pub fn list_serial_ports(&self) -> Result<Vec<SerialPortItemDto>> {
        let ports = serialport::available_ports()
            .map_err(|error| AppError::Other(format!("List serial ports failed: {error}")))?;
        Ok(ports
            .into_iter()
            .map(|item| SerialPortItemDto {
                path: item.port_name.clone(),
                display_name: serial_display_name(&item),
                port_type: serial_port_type_label(&item.port_type).to_string(),
            })
            .collect())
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
        validate_draft_against_capabilities(&req.draft)?;
        let created = self.repo.create_config(req)?;
        self.sync_profile_from_config(&created)?;
        self.get_runtime_config(&created.id)
    }

    pub fn update_config(
        &self,
        id: &str,
        req: UpdateConfigRequest,
    ) -> Result<ConnectionConfigNodeDto> {
        validate_draft_against_capabilities(&req.draft)?;
        let updated = self.repo.update_config(id, req)?;
        self.sync_profile_from_config(&updated)?;
        self.get_runtime_config(id)
    }

    pub fn create_profile(&self, req: CreateProfileRequest) -> Result<ConnectionProfileDto> {
        if let Some(parent_id) = &req.parent_id {
            self.ensure_folder_parent(parent_id)?;
        }
        let draft = self.profile_to_draft(&req.profile, req.secret_payload.as_ref())?;
        validate_draft_against_capabilities(&draft)?;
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
        validate_draft_against_capabilities(&draft)?;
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
        if req.version != 3 {
            return Err(AppError::InvalidPayload(format!(
                "Unsupported connections import version `{}`; expected `3`",
                req.version
            )));
        }
        let imported_nodes = req.nodes.clone();
        let imported_profiles = req.profiles.clone();
        let nodes = self.repo.replace_all(req)?;
        for node in &nodes {
            if let ConnectionNodeDto::Config(config) = node {
                self.sync_profile_from_config(config)?;
            }
        }
        for profile in imported_profiles {
            let node_id = profile.node_id.clone();
            let Some(source_node) = imported_nodes.iter().find_map(|node| match node {
                ConnectionNodeDto::Config(config) if config.id == node_id => Some(config),
                _ => None,
            }) else {
                continue;
            };
            let _ = self.update_profile(
                &node_id,
                crate::types::UpdateProfileRequest {
                    profile,
                    secret_payload: Some(secret_payload_from_imported_node(source_node)),
                },
            )?;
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
            username: if matches!(profile.protocol, ConnectionProtocol::Vnc) {
                String::new()
            } else {
                profile.common.endpoint.username.clone()
            },
            password: if matches!(profile.protocol, ConnectionProtocol::Vnc) {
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
            retry_max_attempts: profile.transport.retry.max_attempts,
            retry_backoff_base_ms: profile.transport.retry.backoff_base_ms,
            retry_backoff_max_ms: profile.transport.retry.backoff_max_ms,
            retry_jitter_ratio: profile.transport.jitter_ratio,
            route_probe_timeout_ms: profile.transport.route_probe_timeout_ms,
            route_health_window_ms: profile.transport.route_health_window_ms,
            tunnel_enabled: profile.tunnel.enabled,
            tunnel_host: profile.tunnel.host.clone(),
            tunnel_port: profile.tunnel.port,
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
            legacy_login_mode: crate::types::LegacyLoginMode::Interactive,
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
            rdp_dynamic_resize: true,
            rdp_printer_redirect: false,
            rdp_target_fps: 30,
            rdp_backup_targets: String::new(),
            rdp_auto_reconnect: true,
            rdp_connect_timeout_ms: 8000,
            rdp_health_check_ms: 5000,
            rdp_legacy_security_enabled: false,
            rdp_tls_validation: "systemOrTrustStore".to_string(),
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
            Some(ProtocolExtension::Telnet(ext)) | Some(ProtocolExtension::Rlogin(ext)) => {
                draft.legacy_login_mode = ext.legacy_login_mode;
            }
            None => {}
            Some(ProtocolExtension::Serial(ext)) => {
                draft.serial_data_bits = ext.data_bits;
                draft.serial_stop_bits = ext.stop_bits.clone();
                draft.serial_parity = ext.parity.clone();
                draft.serial_flow_control = ext.flow_control.clone();
                draft.serial_local_echo = ext.local_echo;
                draft.serial_rts_on_connect = ext.rts_on_connect;
                draft.serial_dtr_on_connect = ext.dtr_on_connect;
            }
        }

        if let Some(rdp) = profile.rdp.as_ref() {
            draft.rdp_resolution = rdp.display.resolution.clone();
            draft.rdp_fullscreen = rdp.display.fullscreen;
            draft.rdp_map_clipboard = rdp.channels.clipboard;
            draft.rdp_local_drives = rdp.channels.drive_redirect;
            draft.rdp_smart_acceleration = rdp.graphics.smart_acceleration;
            draft.rdp_target_fps = rdp.graphics.target_fps;
            draft.rdp_domain = rdp.endpoint.domain.clone();
            draft.rdp_backup_targets = rdp.endpoint.backup_targets.clone();
            draft.rdp_color_depth = rdp.display.color_depth.clone();
            draft.rdp_dynamic_resize = rdp.display.dynamic_resize;
            draft.rdp_audio_mode = match rdp.channels.audio_out.as_str() {
                "remotePlayback" => "local".to_string(),
                "mute" => "mute".to_string(),
                _ => "redirect".to_string(),
            };
            draft.rdp_printer_redirect = rdp.channels.printer_redirect;
            draft.rdp_admin_mode = rdp.endpoint.admin_mode;
            draft.rdp_auto_reconnect = rdp.high_availability.auto_reconnect;
            draft.rdp_connect_timeout_ms = rdp.high_availability.connect_timeout_ms;
            draft.rdp_health_check_ms = rdp.high_availability.health_check_ms;
            draft.rdp_legacy_security_enabled = rdp.security.legacy_rdp_security_enabled;
            draft.rdp_tls_validation = rdp.security.tls_validation.clone();
        }

        if matches!(profile.protocol, ConnectionProtocol::Vnc) {
            draft.vnc.params.insert(
                "Password".to_string(),
                serde_json::Value::String(vnc_password),
            );
        }

        Ok(draft)
    }
}

fn serial_display_name(port: &serialport::SerialPortInfo) -> String {
    match &port.port_type {
        serialport::SerialPortType::UsbPort(info) => {
            let mut parts = Vec::new();
            if let Some(manufacturer) = info.manufacturer.as_deref() {
                let value = manufacturer.trim();
                if !value.is_empty() {
                    parts.push(value.to_string());
                }
            }
            if let Some(product) = info.product.as_deref() {
                let value = product.trim();
                if !value.is_empty() {
                    parts.push(value.to_string());
                }
            }
            if let Some(serial) = info.serial_number.as_deref() {
                let value = serial.trim();
                if !value.is_empty() {
                    parts.push(value.to_string());
                }
            }
            if parts.is_empty() {
                port.port_name.clone()
            } else {
                format!("{} ({})", parts.join(" "), port.port_name)
            }
        }
        _ => port.port_name.clone(),
    }
}

fn serial_port_type_label(port_type: &serialport::SerialPortType) -> &'static str {
    match port_type {
        serialport::SerialPortType::UsbPort(_) => "usb",
        serialport::SerialPortType::BluetoothPort => "bluetooth",
        serialport::SerialPortType::PciPort => "pci",
        serialport::SerialPortType::Unknown => "unknown",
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

fn secret_payload_from_imported_node(
    config: &ConnectionConfigNodeDto,
) -> crate::types::ProfileSecretPayloadDto {
    crate::types::ProfileSecretPayloadDto {
        password: if matches!(config.protocol, ConnectionProtocol::Vnc) {
            config
                .vnc
                .params
                .get("Password")
                .and_then(serde_json::Value::as_str)
                .map(str::to_string)
        } else {
            Some(config.password.clone())
        },
        private_key: Some(config.private_key.clone()),
        private_key_passphrase: Some(config.private_key_passphrase.clone()),
        proxy_password: Some(config.proxy_password.clone()),
        relay_token: Some(config.relay_token.clone()),
    }
}

fn log_connections_error(
    action: &str,
    stage: &str,
    node_id: Option<&str>,
    error: &crate::errors::AppError,
) {
    let db_path = db::instance()
        .map(|db| db.path().display().to_string())
        .unwrap_or_else(|_| "uninitialized".to_string());
    let message = format!(
        "[connections] action={} stage={} node_id={} db_path={} error={}",
        action,
        stage,
        node_id.unwrap_or("-"),
        db_path,
        error
    );
    eprintln!("{message}");
    log::error!("{message}");
}
