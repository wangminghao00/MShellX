use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use super::runtime_state::{
    delete_runtime_snapshot, list_recoverable_connection_ids, upsert_runtime_snapshot,
};
use crate::application::MonitoringApplicationService;
use crate::core::runtime_session::{
    RuntimeSessionCapability, RuntimeSessionDescriptor, RuntimeSessionRegistration,
    RuntimeSessionRegistry, RuntimeSessionType,
};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::{AppError, Result};
use crate::infrastructure::runtime_events::RuntimeEventService;
use crate::infrastructure::startup::StartupVncViewerCliRequest;
use crate::protocols::adapters::{
    MoshSessionAdapter, RdpSessionAdapter, RloginSessionAdapter, SerialSessionAdapter,
    SshSessionAdapter, TelnetSessionAdapter, VncSessionAdapter,
};
use crate::protocols::shared::desktop::{
    DesktopDisplaySize, DesktopProxyOptions, DesktopProxyType, RdpConnectOptions, VncAuthMode,
    VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy, VncPreferredEncoding,
    VncTlsMode, DEFAULT_DESKTOP_HEIGHT, DEFAULT_DESKTOP_WIDTH,
};
use crate::services::connections::ConnectionService;
use crate::services::ssh::SshConnectionOptions;
use crate::services::{
    MoshClient, MoshConnectionOptions, RdpClient, RloginClient, SerialClient, SshClient,
    TelnetClient, VncClient,
};
use crate::types::{
    ConnectionConfigNodeDto, ConnectionProtocol, SshAuthMode, StartupVncViewerCliLaunchResultDto,
    StartupVncViewerCliRequestDto,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalConnectRequest {
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub ssh_auth_mode: Option<SshAuthMode>,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: Option<bool>,
    pub mosh_ssh_port: Option<u16>,
    pub mosh_predict_mode: Option<String>,
    pub mosh_server_command: Option<String>,
    pub mosh_udp_port_range: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OpenSessionKind {
    Terminal,
    Desktop,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopConnectRequest {
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub fullscreen: Option<bool>,
    pub clipboard: Option<bool>,
    pub local_drive_mapping: Option<bool>,
    pub smart_acceleration: Option<bool>,
    pub view_only: Option<bool>,
    pub shared_session: Option<bool>,
    pub preferred_encoding: Option<String>,
    pub color_level: Option<String>,
    pub compression_level: Option<u8>,
    pub quality_level: Option<u8>,
    pub cursor_mode: Option<String>,
    pub tls_mode: Option<String>,
    pub tls_server_name: Option<String>,
    pub vnc_auth_mode: Option<String>,
    pub vnc_encryption_policy: Option<String>,
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
    pub transport_priority: Option<String>,
    pub quic_enabled: Option<bool>,
    pub nat_mode: Option<String>,
    pub stun_servers: Option<String>,
    pub turn_servers: Option<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSessionRequest {
    pub kind: OpenSessionKind,
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub ssh_auth_mode: Option<SshAuthMode>,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: Option<bool>,
    pub mosh_ssh_port: Option<u16>,
    pub mosh_predict_mode: Option<String>,
    pub mosh_server_command: Option<String>,
    pub mosh_udp_port_range: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub fullscreen: Option<bool>,
    pub clipboard: Option<bool>,
    pub local_drive_mapping: Option<bool>,
    pub smart_acceleration: Option<bool>,
    pub view_only: Option<bool>,
    pub shared_session: Option<bool>,
    pub preferred_encoding: Option<String>,
    pub color_level: Option<String>,
    pub compression_level: Option<u8>,
    pub quality_level: Option<u8>,
    pub cursor_mode: Option<String>,
    pub tls_mode: Option<String>,
    pub tls_server_name: Option<String>,
    pub vnc_auth_mode: Option<String>,
    pub vnc_encryption_policy: Option<String>,
    pub proxy_type: Option<String>,
    pub proxy_host: Option<String>,
    pub proxy_port: Option<u16>,
    pub proxy_username: Option<String>,
    pub proxy_password: Option<String>,
    pub transport_priority: Option<String>,
    pub quic_enabled: Option<bool>,
    pub nat_mode: Option<String>,
    pub stun_servers: Option<String>,
    pub turn_servers: Option<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

impl From<TerminalConnectRequest> for OpenSessionRequest {
    fn from(value: TerminalConnectRequest) -> Self {
        Self {
            kind: OpenSessionKind::Terminal,
            protocol: value.protocol,
            host: value.host,
            port: value.port,
            username: value.username,
            ssh_auth_mode: value.ssh_auth_mode,
            password: value.password,
            key_path: value.key_path,
            private_key: value.private_key,
            private_key_passphrase: value.private_key_passphrase,
            keepalive_seconds: value.keepalive_seconds,
            initial_rows: value.initial_rows,
            initial_cols: value.initial_cols,
            terminal_encoding: value.terminal_encoding,
            terminal_type: value.terminal_type,
            startup_command: value.startup_command,
            ssh_strict_host_key: value.ssh_strict_host_key,
            mosh_ssh_port: value.mosh_ssh_port,
            mosh_predict_mode: value.mosh_predict_mode,
            mosh_server_command: value.mosh_server_command,
            mosh_udp_port_range: value.mosh_udp_port_range,
            width: None,
            height: None,
            fullscreen: None,
            clipboard: None,
            local_drive_mapping: None,
            smart_acceleration: None,
            view_only: None,
            shared_session: None,
            preferred_encoding: None,
            color_level: None,
            compression_level: None,
            quality_level: None,
            cursor_mode: None,
            tls_mode: None,
            tls_server_name: None,
            vnc_auth_mode: None,
            vnc_encryption_policy: None,
            proxy_type: None,
            proxy_host: None,
            proxy_port: None,
            proxy_username: None,
            proxy_password: None,
            transport_priority: None,
            quic_enabled: None,
            nat_mode: None,
            stun_servers: None,
            turn_servers: None,
            relay_endpoint: None,
            relay_token: None,
        }
    }
}

impl From<DesktopConnectRequest> for OpenSessionRequest {
    fn from(value: DesktopConnectRequest) -> Self {
        Self {
            kind: OpenSessionKind::Desktop,
            protocol: value.protocol,
            host: value.host,
            port: value.port,
            username: value.username,
            ssh_auth_mode: None,
            password: value.password,
            key_path: None,
            private_key: None,
            private_key_passphrase: None,
            keepalive_seconds: None,
            initial_rows: None,
            initial_cols: None,
            terminal_encoding: None,
            terminal_type: None,
            startup_command: None,
            ssh_strict_host_key: None,
            mosh_ssh_port: None,
            mosh_predict_mode: None,
            mosh_server_command: None,
            mosh_udp_port_range: None,
            width: value.width,
            height: value.height,
            fullscreen: value.fullscreen,
            clipboard: value.clipboard,
            local_drive_mapping: value.local_drive_mapping,
            smart_acceleration: value.smart_acceleration,
            view_only: value.view_only,
            shared_session: value.shared_session,
            preferred_encoding: value.preferred_encoding,
            color_level: value.color_level,
            compression_level: value.compression_level,
            quality_level: value.quality_level,
            cursor_mode: value.cursor_mode,
            tls_mode: value.tls_mode,
            tls_server_name: value.tls_server_name,
            vnc_auth_mode: value.vnc_auth_mode,
            vnc_encryption_policy: value.vnc_encryption_policy,
            proxy_type: value.proxy_type,
            proxy_host: value.proxy_host,
            proxy_port: value.proxy_port,
            proxy_username: value.proxy_username,
            proxy_password: value.proxy_password,
            transport_priority: value.transport_priority,
            quic_enabled: value.quic_enabled,
            nat_mode: value.nat_mode,
            stun_servers: value.stun_servers,
            turn_servers: value.turn_servers,
            relay_endpoint: value.relay_endpoint,
            relay_token: value.relay_token,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDesktopPreferences {
    pub profile: Option<crate::protocols::shared::desktop::DesktopPerformanceProfile>,
    pub target_fps: Option<u16>,
}

#[derive(Clone)]
pub struct RuntimeSessionsApplicationService {
    registry: RuntimeSessionRegistry,
    connections: ConnectionService,
    ssh: SshClient,
    mosh: MoshClient,
    rlogin: RloginClient,
    serial: SerialClient,
    telnet: TelnetClient,
    rdp: RdpClient,
    vnc: VncClient,
    runtime_events: RuntimeEventService,
    monitoring: MonitoringApplicationService,
    startup_vnc_cli: Arc<Mutex<Option<StartupVncViewerCliRequest>>>,
}

impl RuntimeSessionsApplicationService {
    #[allow(clippy::too_many_arguments)]
    #[must_use]
    pub fn new(
        registry: RuntimeSessionRegistry,
        connections: ConnectionService,
        ssh: SshClient,
        mosh: MoshClient,
        rlogin: RloginClient,
        serial: SerialClient,
        telnet: TelnetClient,
        rdp: RdpClient,
        vnc: VncClient,
        runtime_events: RuntimeEventService,
        monitoring: MonitoringApplicationService,
    ) -> Self {
        Self {
            registry,
            connections,
            ssh,
            mosh,
            rlogin,
            serial,
            telnet,
            rdp,
            vnc,
            runtime_events,
            monitoring,
            startup_vnc_cli: Arc::new(Mutex::new(StartupVncViewerCliRequest::from_process_args())),
        }
    }

    pub fn list(&self) -> Vec<RuntimeSessionDescriptor> {
        self.registry.list()
    }

    pub fn get(&self, session_id: &str) -> Result<RuntimeSessionDescriptor> {
        self.registry.get(session_id)
    }

    pub async fn terminal_snapshot(&self, session_id: &str) -> Result<TerminalEventSnapshot> {
        self.registry.terminal(session_id)?.snapshot().await
    }

    pub async fn terminal_write(&self, session_id: &str, data: &str) -> Result<()> {
        self.registry.terminal(session_id)?.write(data).await
    }

    pub async fn terminal_resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        self.registry.terminal(session_id)?.resize(rows, cols).await
    }

    pub async fn close(&self, session_id: &str) -> Result<()> {
        self.monitoring.stop_session_monitoring(session_id).await?;
        let _ = delete_runtime_snapshot(session_id);
        self.registry.control(session_id)?.close().await?;
        self.registry.unregister(session_id)
    }

    pub async fn reconnect(&self, session_id: &str) -> Result<RuntimeSessionDescriptor> {
        self.registry.control(session_id)?.reconnect().await?;
        let descriptor = self.registry.get(session_id)?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    pub async fn restore_snapshots(&self) -> Result<()> {
        let connection_ids = list_recoverable_connection_ids()?;
        for connection_id in connection_ids {
            match self.open_connection(&connection_id, None).await {
                Ok(descriptor) => {
                    let _ = upsert_runtime_snapshot(&descriptor, "open", None);
                }
                Err(error) => {
                    let now = crate::utils::unix_timestamp_ms() as i64;
                    let _ = crate::db::execute(
                        "UPDATE runtime_session_snapshots
                         SET status = 'error', last_error = ?1, updated_at = ?2
                         WHERE connection_id = ?3",
                        rusqlite::params![error.to_string(), now, connection_id],
                    );
                }
            }
        }
        Ok(())
    }

    pub async fn open_connection(
        &self,
        connection_id: &str,
        desktop_preferences: Option<RuntimeDesktopPreferences>,
    ) -> Result<RuntimeSessionDescriptor> {
        let config = self.connections.get_runtime_config(connection_id)?;

        let descriptor = self
            .open_connection_config(Some(connection_id), &config, desktop_preferences)
            .await?;
        if matches!(
            config.protocol,
            ConnectionProtocol::Ssh
                | ConnectionProtocol::Mosh
                | ConnectionProtocol::Telnet
                | ConnectionProtocol::Rlogin
                | ConnectionProtocol::Serial
        ) {
            let _ = self.connections.record_history(connection_id);
        }
        Ok(descriptor)
    }

    pub async fn open_terminal(
        &self,
        request: TerminalConnectRequest,
    ) -> Result<RuntimeSessionDescriptor> {
        self.open_session(request.into()).await
    }

    pub async fn open_desktop(
        &self,
        request: DesktopConnectRequest,
    ) -> Result<RuntimeSessionDescriptor> {
        self.open_session(request.into()).await
    }

    pub async fn open_session(
        &self,
        request: OpenSessionRequest,
    ) -> Result<RuntimeSessionDescriptor> {
        if !super::protocol_launchers::supports_request(request.kind, request.protocol) {
            return Err(AppError::Other(format!(
                "No protocol launcher for {:?}:{:?}",
                request.kind, request.protocol
            )));
        }
        let _launcher = super::protocol_launchers::launcher_name(request.kind, request.protocol);
        match (request.kind, request.protocol) {
            (OpenSessionKind::Terminal, ConnectionProtocol::Ssh) => {
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .ssh
                    .connect(SshConnectionOptions {
                        host: request.host.clone(),
                        port: request.port,
                        username: request.username.unwrap_or_default(),
                        ssh_auth_mode: request.ssh_auth_mode.unwrap_or(SshAuthMode::Password),
                        password: request.password,
                        key_path: request.key_path,
                        private_key: request.private_key,
                        private_key_passphrase: request.private_key_passphrase,
                        keepalive_seconds: request.keepalive_seconds,
                        initial_rows: request.initial_rows,
                        initial_cols: request.initial_cols,
                        proxy,
                        terminal_encoding: request.terminal_encoding,
                        terminal_type: request.terminal_type,
                        startup_command: request.startup_command,
                        ssh_strict_host_key: request.ssh_strict_host_key.unwrap_or(false),
                    })
                    .await?;
                self.register_ssh(None, "SSH Session", request.host, request.port, session_id)
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Mosh) => {
                let session_id = self
                    .mosh
                    .connect(
                        &self.ssh,
                        MoshConnectionOptions {
                            host: request.host.clone(),
                            username: request.username.unwrap_or_default(),
                            ssh_auth_mode: request.ssh_auth_mode.unwrap_or(SshAuthMode::Password),
                            password: request.password,
                            key_path: request.key_path,
                            private_key: request.private_key,
                            private_key_passphrase: request.private_key_passphrase,
                            ssh_strict_host_key: request.ssh_strict_host_key.unwrap_or(false),
                            ssh_port: request.mosh_ssh_port.unwrap_or(22),
                            predict_mode: request
                                .mosh_predict_mode
                                .unwrap_or_else(|| "adaptive".to_string()),
                            server_command: request.mosh_server_command.unwrap_or_default(),
                            udp_port_range: request.mosh_udp_port_range.unwrap_or_default(),
                            terminal_type: request
                                .terminal_type
                                .unwrap_or_else(|| "xterm-256color".to_string()),
                            startup_command: request.startup_command.unwrap_or_default(),
                            keepalive_seconds: request.keepalive_seconds,
                            initial_rows: request.initial_rows.unwrap_or(32),
                            initial_cols: request.initial_cols.unwrap_or(120),
                            udp_port: request.port,
                        },
                    )
                    .await?
                    .session_id;
                self.register_mosh(None, "MOSH Session", request.host, request.port, session_id)
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Telnet) => {
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .telnet
                    .connect(&request.host, request.port, proxy)
                    .await?
                    .session_id;
                self.register_telnet(
                    None,
                    "Telnet Session",
                    request.host,
                    request.port,
                    session_id,
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Rlogin) => {
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .rlogin
                    .connect(
                        &request.host,
                        request.port,
                        request.username.as_deref().unwrap_or_default(),
                        proxy,
                    )
                    .await?
                    .session_id;
                self.register_rlogin(
                    None,
                    "Rlogin Session",
                    request.host,
                    request.port,
                    session_id,
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Serial) => {
                let session_id = self
                    .serial
                    .connect(&request.host, u32::from(request.port))
                    .await?
                    .session_id;
                self.register_serial(
                    None,
                    "Serial Session",
                    request.host,
                    request.port,
                    session_id,
                )
            }
            (OpenSessionKind::Desktop, ConnectionProtocol::Rdp) => {
                let desktop_request = DesktopConnectRequest {
                    protocol: ConnectionProtocol::Rdp,
                    host: request.host.clone(),
                    port: request.port,
                    username: request.username,
                    password: request.password,
                    width: request.width,
                    height: request.height,
                    fullscreen: request.fullscreen,
                    clipboard: request.clipboard,
                    local_drive_mapping: request.local_drive_mapping,
                    smart_acceleration: request.smart_acceleration,
                    view_only: request.view_only,
                    shared_session: request.shared_session,
                    preferred_encoding: request.preferred_encoding,
                    color_level: request.color_level,
                    compression_level: request.compression_level,
                    quality_level: request.quality_level,
                    cursor_mode: request.cursor_mode,
                    tls_mode: request.tls_mode,
                    tls_server_name: request.tls_server_name,
                    vnc_auth_mode: request.vnc_auth_mode,
                    vnc_encryption_policy: request.vnc_encryption_policy,
                    proxy_type: request.proxy_type,
                    proxy_host: request.proxy_host,
                    proxy_port: request.proxy_port,
                    proxy_username: request.proxy_username,
                    proxy_password: request.proxy_password,
                    transport_priority: request.transport_priority,
                    quic_enabled: request.quic_enabled,
                    nat_mode: request.nat_mode,
                    stun_servers: request.stun_servers,
                    turn_servers: request.turn_servers,
                    relay_endpoint: request.relay_endpoint,
                    relay_token: request.relay_token,
                };
                let session_id = self
                    .rdp
                    .connect(
                        &self.runtime_events.app_handle()?,
                        build_rdp_request(&desktop_request),
                    )
                    .await?
                    .session_id;
                self.register_rdp(None, "RDP Desktop", request.host, request.port, session_id)
            }
            (OpenSessionKind::Desktop, ConnectionProtocol::Vnc) => {
                let desktop_request = DesktopConnectRequest {
                    protocol: ConnectionProtocol::Vnc,
                    host: request.host.clone(),
                    port: request.port,
                    username: request.username,
                    password: request.password,
                    width: request.width,
                    height: request.height,
                    fullscreen: request.fullscreen,
                    clipboard: request.clipboard,
                    local_drive_mapping: request.local_drive_mapping,
                    smart_acceleration: request.smart_acceleration,
                    view_only: request.view_only,
                    shared_session: request.shared_session,
                    preferred_encoding: request.preferred_encoding,
                    color_level: request.color_level,
                    compression_level: request.compression_level,
                    quality_level: request.quality_level,
                    cursor_mode: request.cursor_mode,
                    tls_mode: request.tls_mode,
                    tls_server_name: request.tls_server_name,
                    vnc_auth_mode: request.vnc_auth_mode,
                    vnc_encryption_policy: request.vnc_encryption_policy,
                    proxy_type: request.proxy_type,
                    proxy_host: request.proxy_host,
                    proxy_port: request.proxy_port,
                    proxy_username: request.proxy_username,
                    proxy_password: request.proxy_password,
                    transport_priority: request.transport_priority,
                    quic_enabled: request.quic_enabled,
                    nat_mode: request.nat_mode,
                    stun_servers: request.stun_servers,
                    turn_servers: request.turn_servers,
                    relay_endpoint: request.relay_endpoint,
                    relay_token: request.relay_token,
                };
                let session_id = self
                    .vnc
                    .connect(
                        &self.runtime_events.app_handle()?,
                        build_vnc_request(&desktop_request),
                    )
                    .await?
                    .session_id;
                self.register_vnc(None, "VNC Desktop", request.host, request.port, session_id)
            }
            (OpenSessionKind::Terminal, other) => Err(AppError::Other(format!(
                "Terminal open does not support protocol: {other:?}"
            ))),
            (OpenSessionKind::Desktop, other) => Err(AppError::Other(format!(
                "Desktop open does not support protocol: {other:?}"
            ))),
        }
    }

    pub fn peek_startup_vnc_cli_request(&self) -> Result<Option<StartupVncViewerCliRequestDto>> {
        let guard = self
            .startup_vnc_cli
            .lock()
            .map_err(|_| AppError::Other("Acquire startup VNC CLI state failed".to_string()))?;
        Ok(guard.as_ref().map(StartupVncViewerCliRequest::to_dto))
    }

    pub async fn launch_startup_vnc_cli_request(
        &self,
    ) -> Result<Option<StartupVncViewerCliLaunchResultDto>> {
        let request = {
            let mut guard = self
                .startup_vnc_cli
                .lock()
                .map_err(|_| AppError::Other("Acquire startup VNC CLI state failed".to_string()))?;
            guard.take()
        };
        let Some(request) = request else {
            return Ok(None);
        };

        let session_id = self
            .vnc
            .connect(&self.runtime_events.app_handle()?, request.options.clone())
            .await?
            .session_id;
        let descriptor = self.register_vnc(
            Some(request.connection_id.clone()),
            &request.display_name,
            request.options.host.clone(),
            request.options.port,
            session_id.clone(),
        )?;

        Ok(Some(StartupVncViewerCliLaunchResultDto {
            connection_id: request.connection_id,
            display_name: descriptor.display_name,
            host: request.options.host.clone(),
            port: request.options.port,
            tls_server_name: request.options.tls_server_name.clone(),
            runtime_session_id: session_id,
            message: "VNC viewer CLI request opened as runtime session".to_string(),
        }))
    }

    async fn open_connection_config(
        &self,
        connection_id: Option<&str>,
        config: &ConnectionConfigNodeDto,
        desktop_preferences: Option<RuntimeDesktopPreferences>,
    ) -> Result<RuntimeSessionDescriptor> {
        match config.protocol {
            ConnectionProtocol::Ssh => {
                let session_id = self
                    .ssh
                    .connect(ssh_options_from_connection(config))
                    .await?;
                self.register_ssh(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )
            }
            ConnectionProtocol::Mosh => {
                let session_id = self
                    .mosh
                    .connect(&self.ssh, mosh_options_from_connection(config))
                    .await?
                    .session_id;
                self.register_mosh(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )
            }
            ConnectionProtocol::Telnet => {
                let proxy = build_proxy_from_config(config);
                let session_id = self
                    .telnet
                    .connect(&config.host, config.port as u16, proxy)
                    .await?
                    .session_id;
                self.register_telnet(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )
            }
            ConnectionProtocol::Rlogin => {
                let proxy = build_proxy_from_config(config);
                let session_id = self
                    .rlogin
                    .connect(&config.host, config.port as u16, &config.username, proxy)
                    .await?
                    .session_id;
                self.register_rlogin(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )
            }
            ConnectionProtocol::Serial => {
                let session_id = self
                    .serial
                    .connect(&config.host, config.port as u32)
                    .await?
                    .session_id;
                self.register_serial(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )
            }
            ConnectionProtocol::Rdp => {
                let session_id = self
                    .rdp
                    .connect(
                        &self.runtime_events.app_handle()?,
                        RdpConnectOptions::from_connection(config),
                    )
                    .await?
                    .session_id;
                let descriptor = self.register_rdp(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )?;
                self.apply_desktop_preferences(
                    ConnectionProtocol::Rdp,
                    &descriptor.session_id,
                    desktop_preferences.as_ref(),
                )
                .await?;
                Ok(descriptor)
            }
            ConnectionProtocol::Vnc => {
                let session_id = self
                    .vnc
                    .connect(
                        &self.runtime_events.app_handle()?,
                        VncConnectOptions::from_connection(config),
                    )
                    .await?
                    .session_id;
                let descriptor = self.register_vnc(
                    connection_id.map(str::to_string),
                    &config.name,
                    config.host.clone(),
                    config.port as u16,
                    session_id,
                )?;
                self.apply_desktop_preferences(
                    ConnectionProtocol::Vnc,
                    &descriptor.session_id,
                    desktop_preferences.as_ref(),
                )
                .await?;
                Ok(descriptor)
            }
        }
    }

    async fn apply_desktop_preferences(
        &self,
        protocol: ConnectionProtocol,
        session_id: &str,
        preferences: Option<&RuntimeDesktopPreferences>,
    ) -> Result<()> {
        let Some(preferences) = preferences else {
            return Ok(());
        };

        if let Some(profile) = preferences.profile {
            match protocol {
                ConnectionProtocol::Rdp => {
                    self.rdp.set_profile(session_id, profile).await?;
                }
                ConnectionProtocol::Vnc => {
                    self.vnc.set_profile(session_id, profile).await?;
                }
                _ => {}
            }
        }

        if let Some(target_fps) = preferences.target_fps {
            let app_handle = self.runtime_events.app_handle()?;
            match protocol {
                ConnectionProtocol::Rdp => {
                    self.rdp
                        .set_target_fps(&app_handle, session_id, target_fps)
                        .await?;
                }
                ConnectionProtocol::Vnc => {
                    self.vnc
                        .set_target_fps(&app_handle, session_id, target_fps)
                        .await?;
                }
                _ => {}
            }
        }

        Ok(())
    }

    fn register_ssh(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(SshSessionAdapter::new(
            session_id.clone(),
            self.ssh.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Ssh,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
                RuntimeSessionCapability::RemoteExec,
                RuntimeSessionCapability::RemoteFs,
                RuntimeSessionCapability::PortForward,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter.clone()),
            remote_exec: Some(adapter.clone()),
            remote_fs: Some(adapter.clone()),
            port_forward: Some(adapter),
            desktop: None,
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_mosh(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(MoshSessionAdapter::new(
            session_id.clone(),
            self.mosh.clone(),
            self.ssh.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Mosh,
            vec![
                RuntimeSessionCapability::TerminalIo,
                RuntimeSessionCapability::TerminalResize,
            ],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: None,
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_telnet(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(TelnetSessionAdapter::new(
            session_id.clone(),
            self.telnet.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Telnet,
            vec![RuntimeSessionCapability::TerminalIo],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: None,
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_rlogin(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(RloginSessionAdapter::new(
            session_id.clone(),
            self.rlogin.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Rlogin,
            vec![RuntimeSessionCapability::TerminalIo],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: None,
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_serial(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(SerialSessionAdapter::new(
            session_id.clone(),
            self.serial.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Serial,
            vec![RuntimeSessionCapability::TerminalIo],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: Some(adapter),
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: None,
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_rdp(
        &self,
        connection_id: Option<&str>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(RdpSessionAdapter::new(
            session_id.clone(),
            self.rdp.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor(
            session_id,
            RuntimeSessionType::Rdp,
            vec![RuntimeSessionCapability::DesktopControl],
            connection_id,
            display_name,
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: None,
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: Some(adapter),
            desktop_security: None,
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }

    fn register_vnc(
        &self,
        connection_id: Option<String>,
        display_name: &str,
        host: String,
        port: u16,
        session_id: String,
    ) -> Result<RuntimeSessionDescriptor> {
        let adapter = Arc::new(VncSessionAdapter::new(
            session_id.clone(),
            self.vnc.clone(),
            self.runtime_events.clone(),
        ));
        let descriptor = descriptor_owned(
            session_id,
            RuntimeSessionType::Vnc,
            vec![
                RuntimeSessionCapability::DesktopControl,
                RuntimeSessionCapability::DesktopSecurity,
            ],
            connection_id,
            display_name.to_string(),
            Some(host),
            Some(port),
        );
        self.registry.register(RuntimeSessionRegistration {
            descriptor: descriptor.clone(),
            control: adapter.clone(),
            terminal: None,
            remote_exec: None,
            remote_fs: None,
            port_forward: None,
            desktop: Some(adapter.clone()),
            desktop_security: Some(adapter),
        })?;
        let _ = upsert_runtime_snapshot(&descriptor, "open", None);
        Ok(descriptor)
    }
}

fn descriptor(
    session_id: String,
    session_type: RuntimeSessionType,
    capabilities: Vec<RuntimeSessionCapability>,
    connection_id: Option<&str>,
    display_name: &str,
    host: Option<String>,
    port: Option<u16>,
) -> RuntimeSessionDescriptor {
    descriptor_owned(
        session_id,
        session_type,
        capabilities,
        connection_id.map(str::to_string),
        display_name.to_string(),
        host,
        port,
    )
}

fn descriptor_owned(
    session_id: String,
    session_type: RuntimeSessionType,
    capabilities: Vec<RuntimeSessionCapability>,
    connection_id: Option<String>,
    display_name: String,
    host: Option<String>,
    port: Option<u16>,
) -> RuntimeSessionDescriptor {
    RuntimeSessionDescriptor {
        session_id,
        session_type,
        capabilities,
        connection_id,
        host,
        port,
        display_name,
    }
}

fn ssh_options_from_connection(config: &ConnectionConfigNodeDto) -> SshConnectionOptions {
    SshConnectionOptions {
        host: config.host.clone(),
        port: config.port as u16,
        username: config.username.clone(),
        ssh_auth_mode: config.ssh_auth_mode,
        password: non_empty(&config.password),
        key_path: None,
        private_key: non_empty(&config.private_key),
        private_key_passphrase: non_empty(&config.private_key_passphrase),
        keepalive_seconds: (config.ssh_keepalive_seconds > 0)
            .then_some(config.ssh_keepalive_seconds as u64),
        initial_rows: Some(32),
        initial_cols: Some(120),
        proxy: build_proxy_from_config(config),
        terminal_encoding: Some(config.terminal_encoding.clone()),
        terminal_type: Some(config.terminal_type.clone()),
        startup_command: Some(config.startup_command.clone()),
        ssh_strict_host_key: config.ssh_strict_host_key,
    }
}

fn mosh_options_from_connection(config: &ConnectionConfigNodeDto) -> MoshConnectionOptions {
    MoshConnectionOptions {
        host: config.host.clone(),
        username: config.username.clone(),
        ssh_auth_mode: config.ssh_auth_mode,
        password: non_empty(&config.password),
        key_path: None,
        private_key: non_empty(&config.private_key),
        private_key_passphrase: non_empty(&config.private_key_passphrase),
        ssh_strict_host_key: config.ssh_strict_host_key,
        ssh_port: if config.mosh_ssh_port > 0 {
            config.mosh_ssh_port as u16
        } else {
            22
        },
        predict_mode: if config.mosh_predict_mode.trim().is_empty() {
            "adaptive".to_string()
        } else {
            config.mosh_predict_mode.clone()
        },
        server_command: config.mosh_server_command.clone(),
        udp_port_range: config.mosh_udp_port_range.clone(),
        terminal_type: if config.terminal_type.trim().is_empty() {
            "xterm-256color".to_string()
        } else {
            config.terminal_type.clone()
        },
        startup_command: config.startup_command.clone(),
        keepalive_seconds: (config.ssh_keepalive_seconds > 0)
            .then_some(config.ssh_keepalive_seconds as u64),
        initial_rows: 32,
        initial_cols: 120,
        udp_port: config.port as u16,
    }
}

fn build_rdp_request(request: &DesktopConnectRequest) -> RdpConnectOptions {
    RdpConnectOptions {
        host: request.host.clone(),
        port: request.port,
        username: request.username.clone().unwrap_or_default(),
        password: request.password.clone(),
        proxy: build_proxy(request),
        display: DesktopDisplaySize::new(
            request.width.unwrap_or(DEFAULT_DESKTOP_WIDTH),
            request.height.unwrap_or(DEFAULT_DESKTOP_HEIGHT),
        ),
        fullscreen: request.fullscreen.unwrap_or(false),
        clipboard: request.clipboard.unwrap_or(true),
        local_drive_mapping: request.local_drive_mapping.unwrap_or(false),
        smart_acceleration: request.smart_acceleration.unwrap_or(false),
        transport_priority: parse_transport_priority(request.transport_priority.as_deref()),
        quic_enabled: request.quic_enabled.unwrap_or(false),
        nat_mode: normalize_nat_mode(request.nat_mode.as_deref()),
        stun_servers: parse_endpoint_list(request.stun_servers.as_deref()),
        turn_servers: parse_endpoint_list(request.turn_servers.as_deref()),
        relay_endpoint: request
            .relay_endpoint
            .clone()
            .filter(|value| !value.trim().is_empty()),
        relay_token: request
            .relay_token
            .clone()
            .filter(|value| !value.trim().is_empty()),
    }
}

fn build_vnc_request(request: &DesktopConnectRequest) -> VncConnectOptions {
    let auth_mode = request
        .vnc_auth_mode
        .as_deref()
        .map(VncAuthMode::from_config)
        .unwrap_or(VncAuthMode::Auto);
    let encryption_policy = request
        .vnc_encryption_policy
        .as_deref()
        .map(VncEncryptionPolicy::from_config)
        .unwrap_or_else(|| vnc_encryption_policy_from_legacy_tls_mode(request.tls_mode.as_deref()));
    let tls_mode = request
        .tls_mode
        .as_deref()
        .map(VncTlsMode::from_config)
        .unwrap_or_else(|| encryption_policy.legacy_tls_mode());

    VncConnectOptions {
        host: request.host.clone(),
        port: request.port,
        username: request
            .username
            .clone()
            .filter(|value| !value.trim().is_empty()),
        password: request
            .password
            .clone()
            .filter(|value| !value.trim().is_empty()),
        proxy: build_proxy(request),
        display: DesktopDisplaySize::new(
            request.width.unwrap_or(DEFAULT_DESKTOP_WIDTH),
            request.height.unwrap_or(DEFAULT_DESKTOP_HEIGHT),
        ),
        fullscreen: request.fullscreen.unwrap_or(false),
        clipboard: request.clipboard.unwrap_or(true),
        view_only: request.view_only.unwrap_or(false),
        shared_session: request.shared_session.unwrap_or(true),
        preferred_encoding: request
            .preferred_encoding
            .as_deref()
            .map(VncPreferredEncoding::from_config)
            .unwrap_or(VncPreferredEncoding::Auto),
        color_level: request
            .color_level
            .as_deref()
            .map(VncColorLevel::from_config)
            .unwrap_or(VncColorLevel::Full),
        compression_level: request.compression_level.unwrap_or(6).clamp(0, 9),
        quality_level: request.quality_level.unwrap_or(6).clamp(0, 9),
        cursor_mode: request
            .cursor_mode
            .as_deref()
            .map(VncCursorMode::from_config)
            .unwrap_or(VncCursorMode::Remote),
        auth_mode,
        encryption_policy,
        tls_mode,
        tls_server_name: request
            .tls_server_name
            .clone()
            .filter(|value| !value.trim().is_empty()),
        transport_priority: parse_transport_priority(request.transport_priority.as_deref()),
        quic_enabled: request.quic_enabled.unwrap_or(false),
        nat_mode: normalize_nat_mode(request.nat_mode.as_deref()),
        stun_servers: parse_endpoint_list(request.stun_servers.as_deref()),
        turn_servers: parse_endpoint_list(request.turn_servers.as_deref()),
        relay_endpoint: request
            .relay_endpoint
            .clone()
            .filter(|value| !value.trim().is_empty()),
        relay_token: request
            .relay_token
            .clone()
            .filter(|value| !value.trim().is_empty()),
    }
}

fn build_proxy_from_open_request(request: &OpenSessionRequest) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        request.proxy_type.as_deref(),
        request.proxy_host.as_deref(),
        request.proxy_port,
        request.proxy_username.as_deref(),
        request.proxy_password.as_deref(),
    )
}

fn build_proxy_from_config(config: &ConnectionConfigNodeDto) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        Some(config.proxy_type.as_str()),
        Some(config.proxy_host.as_str()),
        Some(config.proxy_port as u16),
        Some(config.proxy_username.as_str()),
        Some(config.proxy_password.as_str()),
    )
}

fn build_proxy(request: &DesktopConnectRequest) -> Option<DesktopProxyOptions> {
    build_proxy_from_parts(
        request.proxy_type.as_deref(),
        request.proxy_host.as_deref(),
        request.proxy_port,
        request.proxy_username.as_deref(),
        request.proxy_password.as_deref(),
    )
}

fn build_proxy_from_parts(
    proxy_type: Option<&str>,
    proxy_host: Option<&str>,
    proxy_port: Option<u16>,
    proxy_username: Option<&str>,
    proxy_password: Option<&str>,
) -> Option<DesktopProxyOptions> {
    let proxy_type = DesktopProxyType::from_config(proxy_type.unwrap_or_default())?;
    let host = proxy_host?.trim();
    if host.is_empty() {
        return None;
    }

    Some(DesktopProxyOptions {
        proxy_type,
        host: host.to_string(),
        port: proxy_port.unwrap_or(0),
        username: proxy_username
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string),
        password: proxy_password
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string),
    })
}

fn vnc_encryption_policy_from_legacy_tls_mode(value: Option<&str>) -> VncEncryptionPolicy {
    match value
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "require" => VncEncryptionPolicy::AlwaysOn,
        "off" => VncEncryptionPolicy::PreferOff,
        _ => VncEncryptionPolicy::ServerChoice,
    }
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn parse_transport_priority(value: Option<&str>) -> Vec<String> {
    let mut next = Vec::new();
    if let Some(value) = value {
        for token in value
            .split([',', ';', '|', '\n', '\r'])
            .map(|item| item.trim().to_ascii_lowercase())
        {
            if token.is_empty() {
                continue;
            }
            if !matches!(token.as_str(), "tcp" | "quic" | "relay") {
                continue;
            }
            if !next.contains(&token) {
                next.push(token);
            }
        }
    }
    if next.is_empty() {
        vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()]
    } else {
        next
    }
}

fn normalize_nat_mode(value: Option<&str>) -> String {
    match value
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "stun-turn" => "stun-turn".to_string(),
        "relay" => "relay".to_string(),
        _ => "off".to_string(),
    }
}

fn parse_endpoint_list(value: Option<&str>) -> Vec<String> {
    value
        .unwrap_or_default()
        .split([',', ';', '\n', '\r'])
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .map(str::to_string)
        .collect()
}


