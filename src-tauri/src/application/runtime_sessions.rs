use super::runtime_state::{
    delete_runtime_snapshot, list_recoverable_connection_ids, upsert_runtime_snapshot,
};
#[path = "runtime_sessions_options.rs"]
mod options;
#[path = "runtime_sessions_registry.rs"]
mod registry;
#[path = "runtime_sessions_requests.rs"]
mod requests;

pub use requests::{OpenSessionKind, OpenSessionRequest};

use self::options::{
    build_proxy_from_config, build_proxy_from_open_request, mosh_options_from_connection,
    ssh_options_from_connection,
};
use crate::application::MonitoringApplicationService;
use crate::core::runtime_session::{RuntimeSessionDescriptor, RuntimeSessionRegistry};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::adapters::ReconnectPolicy;
use crate::services::connections::ConnectionService;
use crate::services::ssh::SshConnectionOptions;
use crate::services::{
    MoshClient, MoshConnectionOptions, RloginClient, RloginConnectionOptions, SerialClient,
    SerialConnectionOptions, SshClient, TelnetClient, TelnetConnectionOptions,
};
use crate::types::{ConnectionConfigNodeDto, ConnectionProtocol, LegacyLoginMode, SshAuthMode};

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

    pub async fn close_all(&self) -> Result<()> {
        let session_ids = self.registry.session_ids();
        for session_id in session_ids {
            let _ = self.close(&session_id).await;
        }

        self.ssh.shutdown_all().await;
        self.mosh.shutdown_all();
        self.rlogin.shutdown_all();
        self.serial.shutdown_all();
        self.telnet.shutdown_all();
        Ok(())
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
        self.open_connection_with_options(connection_id, true, None)
            .await
    }

    pub async fn open_connection_with_options(
        &self,
        connection_id: &str,
        record_history: bool,
        password_override: Option<&str>,
    ) -> Result<RuntimeSessionDescriptor> {
        let mut config = self.connections.get_runtime_config(connection_id)?;
        if let Some(password) = password_override {
            if matches!(config.protocol, ConnectionProtocol::Ssh | ConnectionProtocol::Mosh) {
                config.password = password.to_string();
            }
        }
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
        if record_history
            && matches!(
                config.protocol,
                ConnectionProtocol::Ssh
                    | ConnectionProtocol::Mosh
                    | ConnectionProtocol::Telnet
                    | ConnectionProtocol::Rlogin
                    | ConnectionProtocol::Serial
            )
        {
            let _ = self.connections.record_history(connection_id);
        }
        Ok(descriptor)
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
                let request_port = request.port;
                let port = require_tcp_port(request_port, "port")?;
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .ssh
                    .connect(SshConnectionOptions {
                        host: request.host.clone(),
                        port,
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
                self.register_ssh(
                    None,
                    "SSH Session",
                    request.host,
                    port,
                    session_id,
                    default_reconnect_policy(),
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Mosh) => {
                let request_port = request.port;
                let port = require_tcp_port(request_port, "port")?;
                let proxy = build_proxy_from_open_request(&request);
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
                            proxy,
                            initial_rows: request.initial_rows.unwrap_or(32),
                            initial_cols: request.initial_cols.unwrap_or(120),
                            udp_port: port,
                        },
                    )
                    .await?
                    .session_id;
                self.register_mosh(
                    None,
                    "MOSH Session",
                    request.host,
                    port,
                    session_id,
                    default_reconnect_policy(),
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Telnet) => {
                let request_port = request.port;
                let port = require_tcp_port(request_port, "port")?;
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .telnet
                    .connect_with_options(TelnetConnectionOptions {
                        host: request.host.clone(),
                        port,
                        proxy,
                        terminal_encoding: request
                            .terminal_encoding
                            .unwrap_or_else(|| "utf-8".to_string()),
                        terminal_type: request.terminal_type.unwrap_or_else(|| "xterm".to_string()),
                        startup_command: request.startup_command.unwrap_or_default(),
                        username: request.username.unwrap_or_default(),
                        password: request.password.unwrap_or_default(),
                        legacy_login_mode: request
                            .legacy_login_mode
                            .unwrap_or(LegacyLoginMode::Interactive),
                        initial_rows: request.initial_rows.unwrap_or(32),
                        initial_cols: request.initial_cols.unwrap_or(120),
                    })
                    .await?
                    .session_id;
                self.register_telnet(
                    None,
                    "Telnet Session",
                    request.host,
                    port,
                    session_id,
                    default_reconnect_policy(),
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Rlogin) => {
                let request_port = request.port;
                let port = require_tcp_port(request_port, "port")?;
                let proxy = build_proxy_from_open_request(&request);
                let session_id = self
                    .rlogin
                    .connect_with_options(RloginConnectionOptions {
                        host: request.host.clone(),
                        port,
                        username: request.username.unwrap_or_default(),
                        password: request.password.unwrap_or_default(),
                        proxy,
                        terminal_encoding: request
                            .terminal_encoding
                            .unwrap_or_else(|| "utf-8".to_string()),
                        terminal_type: request.terminal_type.unwrap_or_else(|| "xterm".to_string()),
                        startup_command: request.startup_command.unwrap_or_default(),
                        legacy_login_mode: request
                            .legacy_login_mode
                            .unwrap_or(LegacyLoginMode::Interactive),
                        initial_rows: request.initial_rows.unwrap_or(32),
                        initial_cols: request.initial_cols.unwrap_or(120),
                    })
                    .await?
                    .session_id;
                self.register_rlogin(
                    None,
                    "Rlogin Session",
                    request.host,
                    port,
                    session_id,
                    default_reconnect_policy(),
                )
            }
            (OpenSessionKind::Terminal, ConnectionProtocol::Serial) => {
                let request_port = request.port;
                let baud_rate = request.serial_baud_rate.unwrap_or(request_port);
                let session_id = self
                    .serial
                    .connect_with_options(SerialConnectionOptions {
                        port_name: request.host.clone(),
                        baud_rate,
                        data_bits: request.serial_data_bits.unwrap_or(8),
                        stop_bits: request.serial_stop_bits.unwrap_or_else(|| "1".to_string()),
                        parity: request.serial_parity.unwrap_or_else(|| "none".to_string()),
                        flow_control: request
                            .serial_flow_control
                            .unwrap_or_else(|| "none".to_string()),
                        local_echo: request.serial_local_echo.unwrap_or(false),
                        rts_on_connect: request.serial_rts_on_connect.unwrap_or(true),
                        dtr_on_connect: request.serial_dtr_on_connect.unwrap_or(true),
                        terminal_encoding: request
                            .terminal_encoding
                            .unwrap_or_else(|| "utf-8".to_string()),
                    })
                    .await?
                    .session_id;
                self.register_serial(
                    None,
                    "Serial Session",
                    request.host,
                    session_id,
                    default_reconnect_policy(),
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
                let port = require_tcp_port_i64(config.port, "config.port")?;
                let session_id = self
                    .ssh
                    .connect(ssh_options_from_connection(config, port))
                    .await?;
                self.register_ssh(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    port,
                    session_id,
                    reconnect_policy_from_config(config),
                )
            }
            ConnectionProtocol::Mosh => {
                let port = require_tcp_port_i64(config.port, "config.port")?;
                let session_id = self
                    .mosh
                    .connect(&self.ssh, mosh_options_from_connection(config, port))
                    .await?
                    .session_id;
                self.register_mosh(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    port,
                    session_id,
                    reconnect_policy_from_config(config),
                )
            }
            ConnectionProtocol::Telnet => {
                let port = require_tcp_port_i64(config.port, "config.port")?;
                let proxy = build_proxy_from_config(config);
                let session_id = self
                    .telnet
                    .connect_with_options(TelnetConnectionOptions {
                        host: config.host.clone(),
                        port,
                        proxy,
                        terminal_encoding: config.terminal_encoding.clone(),
                        terminal_type: config.terminal_type.clone(),
                        startup_command: config.startup_command.clone(),
                        username: config.username.clone(),
                        password: config.password.clone(),
                        legacy_login_mode: config.legacy_login_mode,
                        initial_rows: 32,
                        initial_cols: 120,
                    })
                    .await?
                    .session_id;
                self.register_telnet(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    port,
                    session_id,
                    reconnect_policy_from_config(config),
                )
            }
            ConnectionProtocol::Rlogin => {
                let port = require_tcp_port_i64(config.port, "config.port")?;
                let proxy = build_proxy_from_config(config);
                let session_id = self
                    .rlogin
                    .connect_with_options(RloginConnectionOptions {
                        host: config.host.clone(),
                        port,
                        username: config.username.clone(),
                        password: config.password.clone(),
                        proxy,
                        terminal_encoding: config.terminal_encoding.clone(),
                        terminal_type: config.terminal_type.clone(),
                        startup_command: config.startup_command.clone(),
                        legacy_login_mode: config.legacy_login_mode,
                        initial_rows: 32,
                        initial_cols: 120,
                    })
                    .await?
                    .session_id;
                self.register_rlogin(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    port,
                    session_id,
                    reconnect_policy_from_config(config),
                )
            }
            ConnectionProtocol::Serial => {
                let session_id = self
                    .serial
                    .connect_with_options(SerialConnectionOptions {
                        port_name: config.host.clone(),
                        baud_rate: config.port as u32,
                        data_bits: config.serial_data_bits as u8,
                        stop_bits: config.serial_stop_bits.clone(),
                        parity: config.serial_parity.clone(),
                        flow_control: config.serial_flow_control.clone(),
                        local_echo: config.serial_local_echo,
                        rts_on_connect: config.serial_rts_on_connect,
                        dtr_on_connect: config.serial_dtr_on_connect,
                        terminal_encoding: config.terminal_encoding.clone(),
                    })
                    .await?
                    .session_id;
                self.register_serial(
                    connection_id,
                    &config.name,
                    config.host.clone(),
                    session_id,
                    reconnect_policy_from_config(config),
                )
            }
            ConnectionProtocol::Rdp | ConnectionProtocol::Vnc => Err(AppError::Other(format!(
                "Desktop protocols are not supported by runtime sessions: {:?}",
                config.protocol
            ))),
        }
    }
}

fn default_reconnect_policy() -> ReconnectPolicy {
    ReconnectPolicy::default()
}

fn reconnect_policy_from_config(config: &ConnectionConfigNodeDto) -> ReconnectPolicy {
    ReconnectPolicy {
        max_attempts: u16::try_from(config.retry_max_attempts)
            .ok()
            .filter(|attempts| *attempts > 0)
            .unwrap_or(1),
        backoff_base_ms: u64::try_from(config.retry_backoff_base_ms).unwrap_or(500),
        backoff_max_ms: u64::try_from(config.retry_backoff_max_ms).unwrap_or(5000),
        jitter_ratio: config.retry_jitter_ratio,
    }
}

fn require_tcp_port(port: u32, field: &str) -> Result<u16> {
    u16::try_from(port)
        .ok()
        .filter(|value| *value > 0)
        .ok_or_else(|| AppError::Other(format!("{field} out of range (expected 1..65535): {port}")))
}

fn require_tcp_port_i64(port: i64, field: &str) -> Result<u16> {
    u32::try_from(port)
        .ok()
        .and_then(|value| require_tcp_port(value, field).ok())
        .ok_or_else(|| AppError::Other(format!("{field} out of range (expected 1..65535): {port}")))
}

#[cfg(test)]
mod tests {
    use super::{require_tcp_port, require_tcp_port_i64};

    #[test]
    fn require_tcp_port_accepts_valid_range() {
        assert_eq!(
            require_tcp_port(22, "port").expect("22 should be valid"),
            22
        );
        assert_eq!(
            require_tcp_port(65535, "port").expect("65535 should be valid"),
            65535
        );
    }

    #[test]
    fn require_tcp_port_rejects_out_of_range() {
        assert!(require_tcp_port(0, "port").is_err());
        assert!(require_tcp_port(65536, "port").is_err());
    }

    #[test]
    fn require_tcp_port_i64_rejects_negative_and_large_values() {
        assert!(require_tcp_port_i64(-1, "port").is_err());
        assert!(require_tcp_port_i64(70_000, "port").is_err());
    }
}
