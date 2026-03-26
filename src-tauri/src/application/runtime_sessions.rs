use super::runtime_state::{
    delete_runtime_snapshot, list_recoverable_connection_ids, upsert_runtime_snapshot,
};
#[path = "runtime_sessions_options.rs"]
mod options;
#[path = "runtime_sessions_registry.rs"]
mod registry;
#[path = "runtime_sessions_requests.rs"]
mod requests;

pub use requests::{
    OpenSessionKind, OpenSessionRequest, TerminalConnectRequest,
};

use self::options::{
    build_proxy_from_config, build_proxy_from_open_request, mosh_options_from_connection,
    ssh_options_from_connection,
};
use crate::application::MonitoringApplicationService;
use crate::core::runtime_session::{RuntimeSessionDescriptor, RuntimeSessionRegistry};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::services::connections::ConnectionService;
use crate::services::ssh::SshConnectionOptions;
use crate::services::{
    MoshClient, MoshConnectionOptions, RloginClient, SerialClient, SshClient, TelnetClient,
};
use crate::types::{ConnectionConfigNodeDto, ConnectionProtocol, SshAuthMode};

#[derive(Clone)]
pub struct RuntimeSessionsApplicationService {
    registry: RuntimeSessionRegistry,
    connections: ConnectionService,
    ssh: SshClient,
    mosh: MoshClient,
    rlogin: RloginClient,
    serial: SerialClient,
    telnet: TelnetClient,
    realtime: WebSocketService,
    monitoring: MonitoringApplicationService,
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
        realtime: WebSocketService,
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
            realtime,
            monitoring,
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
            match self.open_connection(&connection_id).await {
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

    pub async fn open_connection(&self, connection_id: &str) -> Result<RuntimeSessionDescriptor> {
        let config = self.connections.get_runtime_config(connection_id)?;
        if !matches!(
            config.protocol,
            ConnectionProtocol::Ssh
                | ConnectionProtocol::Mosh
                | ConnectionProtocol::Telnet
                | ConnectionProtocol::Rlogin
                | ConnectionProtocol::Serial
        ) {
            return Err(AppError::Other(format!(
                "runtime_sessions_open_connection only supports terminal protocols: {:?}",
                config.protocol
            )));
        }

        let descriptor = self
            .open_connection_config(Some(connection_id), &config)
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

    pub async fn open_session(
        &self,
        request: OpenSessionRequest,
    ) -> Result<RuntimeSessionDescriptor> {
        if !matches!(request.kind, OpenSessionKind::Terminal) {
            return Err(AppError::Other(
                "runtime_sessions_open only supports terminal sessions".to_string(),
            ));
        }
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
            (OpenSessionKind::Terminal, other) => Err(AppError::Other(format!(
                "Terminal open does not support protocol: {other:?}"
            ))),
        }
    }

    async fn open_connection_config(
        &self,
        connection_id: Option<&str>,
        config: &ConnectionConfigNodeDto,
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
            ConnectionProtocol::Rdp
            | ConnectionProtocol::Vnc
            | ConnectionProtocol::Webrtc => Err(AppError::Other(format!(
                "Desktop protocols are not supported by runtime sessions: {:?}",
                config.protocol
            ))),
        }
    }
}
