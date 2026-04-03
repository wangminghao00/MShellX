use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine as _;
use dashmap::DashMap;

use crate::application::DesktopSessionsApplicationService;
use crate::config;
use crate::daemon::DaemonClient;
use crate::db;
use crate::errors::Result;
use crate::infrastructure::desktop_realtime::{DesktopRealtimeSessionHub, DesktopWebSocketService};
use crate::services::{ConnectionService, RdpClient, VncClient, VncTrustStore};
use crate::types::{
    DesktopProcessLaunchContextDto, WorkspaceWindowLaunchContextDto, DESKTOP_LAUNCH_CONTEXT_ENV,
    WORKSPACE_LAUNCH_CONTEXT_ENV,
};

use super::proxy::{
    AiProxyService, ConnectionsProxyService, MonitoringProxyService, PortForwardsProxyService,
    RealtimeProxyService, RemoteExecProxyService, RemoteFileSystemProxyService,
    RuntimeSessionsProxyService, SchedulerProxyService, TerminalSessionsProxyService,
    WorkspaceWindowsProxyService,
};

const WINDOW_HEARTBEAT_PERIOD: Duration = Duration::from_secs(5);

#[derive(Debug, Clone)]
pub struct WindowLeaseManager {
    client: Arc<DaemonClient>,
    active_windows: Arc<DashMap<String, String>>,
}

impl WindowLeaseManager {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        let manager = Self {
            client,
            active_windows: Arc::new(DashMap::new()),
        };
        manager.spawn_heartbeat_loop();
        manager
    }

    pub fn register_window_label(&self, label: &str) -> Result<String> {
        if let Some(existing) = self.active_windows.get(label) {
            return Ok(existing.value().clone());
        }
        let window_id = self.client.window_id(label);
        self.client.register_window(&window_id)?;
        self.active_windows
            .insert(label.to_string(), window_id.clone());
        Ok(window_id)
    }

    pub fn release_window_label(&self, label: &str) -> Result<()> {
        let window_id = self
            .active_windows
            .remove(label)
            .map(|(_, value)| value)
            .unwrap_or_else(|| self.client.window_id(label));
        self.client.release_window(&window_id)
    }

    pub fn window_id_for_label(&self, label: &str) -> String {
        self.active_windows
            .get(label)
            .map(|entry| entry.value().clone())
            .unwrap_or_else(|| self.client.window_id(label))
    }

    fn spawn_heartbeat_loop(&self) {
        let manager = self.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(WINDOW_HEARTBEAT_PERIOD);
            let window_ids = manager
                .active_windows
                .iter()
                .map(|entry| entry.value().clone())
                .collect::<Vec<_>>();
            for window_id in window_ids {
                if let Err(error) = manager.client.heartbeat_window(&window_id) {
                    log::warn!("Window lease heartbeat failed: {}", error);
                }
            }
        });
    }
}

#[derive(Debug, Clone)]
pub struct AppContext {
    window_leases: WindowLeaseManager,
    launch_context: Arc<Mutex<Option<WorkspaceWindowLaunchContextDto>>>,
    desktop_launch_context: Arc<Mutex<Option<DesktopProcessLaunchContextDto>>>,
    connections: ConnectionsProxyService,
    runtime_sessions: RuntimeSessionsProxyService,
    terminal_sessions: TerminalSessionsProxyService,
    remote_exec: RemoteExecProxyService,
    remote_fs: RemoteFileSystemProxyService,
    port_forwards: PortForwardsProxyService,
    monitoring: MonitoringProxyService,
    scheduler: SchedulerProxyService,
    realtime: RealtimeProxyService,
    workspace_windows: WorkspaceWindowsProxyService,
    ai: AiProxyService,
    desktop_sessions: DesktopSessionsApplicationService,
    desktop_realtime: DesktopWebSocketService,
}

impl AppContext {
    pub fn new() -> Result<Self> {
        let _config = config::load()?;
        db::init()?;

        let client = Arc::new(DaemonClient::new()?);
        let window_leases = WindowLeaseManager::new(client.clone());
        let launch_context = Arc::new(Mutex::new(parse_launch_context_from_env()));
        let desktop_launch_context = Arc::new(Mutex::new(parse_desktop_launch_context_from_env()));
        let desktop_realtime_hub = DesktopRealtimeSessionHub::default();
        let desktop_sessions = DesktopSessionsApplicationService::new(
            ConnectionService::new(),
            RdpClient::new(desktop_realtime_hub.clone()),
            VncClient::new(VncTrustStore::new(), desktop_realtime_hub.clone()),
        );
        let desktop_realtime = DesktopWebSocketService::new(desktop_sessions.clone());

        Ok(Self {
            window_leases,
            launch_context,
            desktop_launch_context,
            connections: ConnectionsProxyService::new(client.clone()),
            runtime_sessions: RuntimeSessionsProxyService::new(client.clone()),
            terminal_sessions: TerminalSessionsProxyService::new(client.clone()),
            remote_exec: RemoteExecProxyService::new(client.clone()),
            remote_fs: RemoteFileSystemProxyService::new(client.clone()),
            port_forwards: PortForwardsProxyService::new(client.clone()),
            monitoring: MonitoringProxyService::new(client.clone()),
            scheduler: SchedulerProxyService::new(client.clone()),
            realtime: RealtimeProxyService::new(client.clone()),
            ai: AiProxyService::new(client.clone()),
            workspace_windows: WorkspaceWindowsProxyService::new(client),
            desktop_sessions,
            desktop_realtime,
        })
    }

    pub fn window_leases(&self) -> &WindowLeaseManager {
        &self.window_leases
    }

    pub fn take_launch_context(&self) -> Option<WorkspaceWindowLaunchContextDto> {
        self.launch_context
            .lock()
            .ok()
            .and_then(|mut guard| guard.take())
    }

    pub fn take_desktop_launch_context(&self) -> Option<DesktopProcessLaunchContextDto> {
        self.desktop_launch_context
            .lock()
            .ok()
            .and_then(|mut guard| guard.take())
    }

    pub fn connections(&self) -> &ConnectionsProxyService {
        &self.connections
    }

    pub fn runtime_sessions(&self) -> &RuntimeSessionsProxyService {
        &self.runtime_sessions
    }

    pub fn terminal_sessions(&self) -> &TerminalSessionsProxyService {
        &self.terminal_sessions
    }

    pub fn remote_exec(&self) -> &RemoteExecProxyService {
        &self.remote_exec
    }

    pub fn remote_fs(&self) -> &RemoteFileSystemProxyService {
        &self.remote_fs
    }

    pub fn port_forwards(&self) -> &PortForwardsProxyService {
        &self.port_forwards
    }

    pub fn monitoring(&self) -> &MonitoringProxyService {
        &self.monitoring
    }

    pub fn scheduler(&self) -> &SchedulerProxyService {
        &self.scheduler
    }

    pub fn realtime(&self) -> &RealtimeProxyService {
        &self.realtime
    }

    pub fn workspace_windows(&self) -> &WorkspaceWindowsProxyService {
        &self.workspace_windows
    }

    pub fn ai(&self) -> &AiProxyService {
        &self.ai
    }

    pub fn desktop_sessions(&self) -> &DesktopSessionsApplicationService {
        &self.desktop_sessions
    }

    pub fn desktop_realtime(&self) -> &DesktopWebSocketService {
        &self.desktop_realtime
    }
}

fn parse_launch_context_from_env() -> Option<WorkspaceWindowLaunchContextDto> {
    let encoded = std::env::var(WORKSPACE_LAUNCH_CONTEXT_ENV).ok()?;
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .ok()?;
    serde_json::from_slice::<WorkspaceWindowLaunchContextDto>(&decoded).ok()
}

fn parse_desktop_launch_context_from_env() -> Option<DesktopProcessLaunchContextDto> {
    let encoded = std::env::var(DESKTOP_LAUNCH_CONTEXT_ENV).ok()?;
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .ok()?;
    serde_json::from_slice::<DesktopProcessLaunchContextDto>(&decoded).ok()
}
