use std::sync::Arc;

use crate::application::{
    ConnectionsApplicationService, DesktopSessionsApplicationService, LoggingApplicationService,
    MonitoringApplicationService, PortForwardsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService, TerminalSessionsApplicationService,
    WorkspaceWindowsApplicationService,
};
use crate::config;
use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::db;
use crate::errors::Result;
use crate::infrastructure::logging::LoggerService;
use crate::infrastructure::monitoring::SystemMonitor;
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::adapters::SshEphemeralExecPort;
use crate::services::{
    ConnectionService, MoshClient, RdpClient, RloginClient, SchedulerService, SerialClient,
    SshClient, TelnetClient, VncClient, VncTrustStore,
};

#[derive(Clone)]
pub struct DaemonContext {
    connections: ConnectionsApplicationService,
    logging: LoggingApplicationService,
    runtime_sessions: RuntimeSessionsApplicationService,
    terminal_sessions: TerminalSessionsApplicationService,
    desktop_sessions: DesktopSessionsApplicationService,
    remote_exec: RemoteExecApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
    port_forwards: PortForwardsApplicationService,
    monitoring: MonitoringApplicationService,
    scheduler: SchedulerApplicationService,
    realtime: WebSocketService,
    workspace_windows: WorkspaceWindowsApplicationService,
}

impl DaemonContext {
    pub fn new() -> Result<Self> {
        let _config = config::load()?;
        db::init()?;

        let registry = RuntimeSessionRegistry::new();
        let connection_service = ConnectionService::new();
        let logger_service = LoggerService::new();
        let monitor = SystemMonitor::new();
        let realtime = WebSocketService::new(registry.clone(), monitor.clone());
        let ssh = SshClient::new(realtime.clone());
        let mosh = MoshClient::new(realtime.clone());
        let rlogin = RloginClient::new(realtime.clone());
        let serial = SerialClient::new(realtime.clone());
        let telnet = TelnetClient::new(realtime.clone());
        let rdp = RdpClient::new();
        let vnc = VncClient::new(VncTrustStore::new());
        let monitoring = MonitoringApplicationService::new(monitor, registry.clone());

        let runtime_sessions = RuntimeSessionsApplicationService::new(
            registry.clone(),
            connection_service.clone(),
            ssh.clone(),
            mosh.clone(),
            rlogin.clone(),
            serial.clone(),
            telnet.clone(),
            rdp.clone(),
            vnc.clone(),
            realtime.clone(),
            monitoring.clone(),
        );

        let connections = ConnectionsApplicationService::new(connection_service.clone());
        let logging = LoggingApplicationService::new(logger_service.clone());
        let terminal_sessions = TerminalSessionsApplicationService::new(runtime_sessions.clone());
        let desktop_sessions =
            DesktopSessionsApplicationService::new(runtime_sessions.clone(), registry.clone());
        let remote_exec = RemoteExecApplicationService::new(registry.clone());
        let remote_fs = RemoteFileSystemApplicationService::new(registry.clone());
        let port_forwards = PortForwardsApplicationService::new(registry.clone());
        let scheduler = SchedulerApplicationService::new(SchedulerService::new(
            connection_service,
            Arc::new(SshEphemeralExecPort::new(ssh, realtime.clone())),
            realtime.clone(),
        ));
        let workspace_windows = WorkspaceWindowsApplicationService::new();

        Ok(Self {
            connections,
            logging,
            runtime_sessions,
            terminal_sessions,
            desktop_sessions,
            remote_exec,
            remote_fs,
            port_forwards,
            monitoring,
            scheduler,
            realtime,
            workspace_windows,
        })
    }

    pub fn connections(&self) -> &ConnectionsApplicationService {
        &self.connections
    }

    pub fn logging(&self) -> &LoggingApplicationService {
        &self.logging
    }

    pub fn runtime_sessions(&self) -> &RuntimeSessionsApplicationService {
        &self.runtime_sessions
    }

    pub fn terminal_sessions(&self) -> &TerminalSessionsApplicationService {
        &self.terminal_sessions
    }

    pub fn desktop_sessions(&self) -> &DesktopSessionsApplicationService {
        &self.desktop_sessions
    }

    pub fn remote_exec(&self) -> &RemoteExecApplicationService {
        &self.remote_exec
    }

    pub fn remote_fs(&self) -> &RemoteFileSystemApplicationService {
        &self.remote_fs
    }

    pub fn port_forwards(&self) -> &PortForwardsApplicationService {
        &self.port_forwards
    }

    pub fn monitoring(&self) -> &MonitoringApplicationService {
        &self.monitoring
    }

    pub fn scheduler(&self) -> &SchedulerApplicationService {
        &self.scheduler
    }

    pub fn realtime(&self) -> &WebSocketService {
        &self.realtime
    }

    pub fn workspace_windows(&self) -> &WorkspaceWindowsApplicationService {
        &self.workspace_windows
    }

    pub async fn start(&self) -> Result<()> {
        self.logging
            .inner()
            .info_with_source("daemon-context", "Backend daemon context started");
        if let Err(error) = self.runtime_sessions.restore_snapshots().await {
            self.logging().inner().log_with_source(
                log::Level::Warn,
                "runtime-recovery",
                &format!("Restore runtime session snapshots failed: {error}"),
            );
        }
        if let Err(error) = self.remote_fs.restore_transfer_state() {
            self.logging().inner().log_with_source(
                log::Level::Warn,
                "transfer-recovery",
                &format!("Recover transfer task state failed: {error}"),
            );
        }
        Ok(())
    }
}
