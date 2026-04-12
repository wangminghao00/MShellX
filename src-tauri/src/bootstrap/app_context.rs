use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;
use tokio::sync::{Mutex as AsyncMutex, Notify};

use crate::ai::AiService;
use crate::application::{
    ConnectionsApplicationService, DesktopSessionsApplicationService, MonitoringApplicationService,
    PortForwardsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService, WorkspaceSessionsApplicationService,
    WorkspaceWindowsApplicationService,
};
use crate::errors::Result;
use crate::infrastructure::desktop_realtime::{DesktopRealtimeSessionHub, DesktopWebSocketService};
use crate::infrastructure::realtime::WebSocketService;
use crate::services::{RdpClient, VncClient, VncTrustStore};
use crate::types::{DesktopProcessLaunchContextDto, WorkspaceWindowLaunchContextDto};

use super::CoreServices;

#[derive(Debug, Clone)]
pub struct WindowIdentityRegistry {
    shell_id: String,
    window_ids: Arc<DashMap<String, String>>,
}

impl WindowIdentityRegistry {
    pub fn new() -> Self {
        Self {
            shell_id: crate::utils::generate_id(),
            window_ids: Arc::new(DashMap::new()),
        }
    }

    pub fn register_window_label(&self, label: &str) -> String {
        if let Some(existing) = self.window_ids.get(label) {
            return existing.value().clone();
        }
        let window_id = self.window_id(label);
        self.window_ids.insert(label.to_string(), window_id.clone());
        window_id
    }

    pub fn release_window_label(&self, label: &str) -> Option<String> {
        self.window_ids.remove(label).map(|(_, value)| value)
    }

    pub fn window_id_for_label(&self, label: &str) -> String {
        self.window_ids
            .get(label)
            .map(|entry| entry.value().clone())
            .unwrap_or_else(|| self.window_id(label))
    }

    fn window_id(&self, label: &str) -> String {
        format!("{}:{label}", self.shell_id)
    }
}

#[derive(Clone)]
pub struct AppContext {
    core: CoreServices,
    window_registry: WindowIdentityRegistry,
    window_build_gate: Arc<AsyncMutex<()>>,
    window_ready_notifiers: Arc<DashMap<String, Arc<WindowReadySignal>>>,
    launch_contexts: Arc<DashMap<String, WorkspaceWindowLaunchContextDto>>,
    desktop_launch_contexts: Arc<DashMap<String, DesktopProcessLaunchContextDto>>,
    pending_app_exit_windows: Arc<DashMap<String, ()>>,
    shutdown_started: Arc<AtomicBool>,
    desktop_sessions: DesktopSessionsApplicationService,
    desktop_realtime: DesktopWebSocketService,
}

#[derive(Debug)]
struct WindowReadySignal {
    ready: AtomicBool,
    notify: Notify,
}

impl AppContext {
    pub fn new() -> Result<Self> {
        let core = CoreServices::new()?;
        let desktop_realtime_hub = DesktopRealtimeSessionHub::default();
        let desktop_sessions = DesktopSessionsApplicationService::new(
            core.connections().inner().clone(),
            RdpClient::new(desktop_realtime_hub.clone()),
            VncClient::new(VncTrustStore::new(), desktop_realtime_hub.clone()),
        );
        let desktop_realtime = DesktopWebSocketService::new(desktop_sessions.clone());

        Ok(Self {
            core,
            window_registry: WindowIdentityRegistry::new(),
            window_build_gate: Arc::new(AsyncMutex::new(())),
            window_ready_notifiers: Arc::new(DashMap::new()),
            launch_contexts: Arc::new(DashMap::new()),
            desktop_launch_contexts: Arc::new(DashMap::new()),
            pending_app_exit_windows: Arc::new(DashMap::new()),
            shutdown_started: Arc::new(AtomicBool::new(false)),
            desktop_sessions,
            desktop_realtime,
        })
    }

    pub fn bind_realtime_services(&self, app: tauri::AppHandle<tauri::Wry>) {
        self.realtime().bind_app_handle(app.clone());
        self.desktop_realtime().bind_app_handle(app);
    }

    pub fn start_background_tasks(&self) {
        let core = self.core.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(error) = core.start_background_tasks().await {
                log::error!("Start background recovery tasks failed: {}", error);
            }
        });
    }

    pub fn window_registry(&self) -> &WindowIdentityRegistry {
        &self.window_registry
    }

    pub fn window_build_gate(&self) -> Arc<AsyncMutex<()>> {
        self.window_build_gate.clone()
    }

    pub fn prepare_window_ready_wait(&self, label: &str) {
        self.window_ready_notifiers.insert(
            label.to_string(),
            Arc::new(WindowReadySignal {
                ready: AtomicBool::new(false),
                notify: Notify::new(),
            }),
        );
    }

    pub fn mark_window_ready(&self, label: &str) {
        if let Some(signal) = self
            .window_ready_notifiers
            .get(label)
            .map(|entry| entry.value().clone())
        {
            signal.ready.store(true, Ordering::SeqCst);
            signal.notify.notify_waiters();
        }
    }

    pub async fn wait_window_ready(&self, label: &str, timeout: Duration) -> Result<()> {
        let signal = self
            .window_ready_notifiers
            .get(label)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| {
                crate::errors::AppError::Other(format!("Window ready notifier missing for {label}"))
            })?;
        if signal.ready.load(Ordering::SeqCst) {
            return Ok(());
        }
        match tokio::time::timeout(timeout, signal.notify.notified()).await {
            Ok(()) => Ok(()),
            Err(_) => Err(crate::errors::AppError::Other(format!(
                "Window ready timeout for {label}"
            ))),
        }
    }

    pub fn clear_window_ready_wait(&self, label: &str) {
        self.window_ready_notifiers.remove(label);
    }

    pub fn set_launch_context_for_label(
        &self,
        label: String,
        context: WorkspaceWindowLaunchContextDto,
    ) {
        self.launch_contexts.insert(label, context);
    }

    pub fn take_launch_context_for_label(
        &self,
        label: &str,
    ) -> Option<WorkspaceWindowLaunchContextDto> {
        self.launch_contexts
            .remove(label)
            .map(|(_, context)| context)
    }

    pub fn set_desktop_launch_context_for_label(
        &self,
        label: String,
        context: DesktopProcessLaunchContextDto,
    ) {
        self.desktop_launch_contexts.insert(label, context);
    }

    pub fn take_desktop_launch_context_for_label(
        &self,
        label: &str,
    ) -> Option<DesktopProcessLaunchContextDto> {
        self.desktop_launch_contexts
            .remove(label)
            .map(|(_, context)| context)
    }

    pub fn clear_window_state(&self, label: &str) {
        self.window_registry.release_window_label(label);
        self.clear_window_ready_wait(label);
        self.launch_contexts.remove(label);
        self.desktop_launch_contexts.remove(label);
    }

    pub fn request_application_exit(&self, label: &str) {
        self.pending_app_exit_windows.insert(label.to_string(), ());
    }

    pub fn clear_application_exit_request(&self, label: &str) {
        self.pending_app_exit_windows.remove(label);
    }

    pub fn take_application_exit_request(&self, label: &str) -> bool {
        self.pending_app_exit_windows.remove(label).is_some()
    }

    pub fn begin_application_shutdown(&self, app: tauri::AppHandle<tauri::Wry>) {
        if self.shutdown_started.swap(true, Ordering::SeqCst) {
            return;
        }

        let context = self.clone();
        tauri::async_runtime::spawn(async move {
            context.run_application_shutdown(&app).await;
            app.exit(0);
        });
    }

    async fn run_application_shutdown(&self, app: &tauri::AppHandle<tauri::Wry>) {
        self.ai().shutdown();

        if let Err(error) = self.desktop_sessions.close_all(app).await {
            log::warn!(
                "Close desktop sessions during app shutdown failed: {}",
                error
            );
        }

        if let Err(error) = self.runtime_sessions().close_all().await {
            log::warn!(
                "Close runtime sessions during app shutdown failed: {}",
                error
            );
        }
    }

    pub fn connections(&self) -> &ConnectionsApplicationService {
        self.core.connections()
    }

    pub fn runtime_sessions(&self) -> &RuntimeSessionsApplicationService {
        self.core.runtime_sessions()
    }

    pub fn remote_exec(&self) -> &RemoteExecApplicationService {
        self.core.remote_exec()
    }

    pub fn remote_fs(&self) -> &RemoteFileSystemApplicationService {
        self.core.remote_fs()
    }

    pub fn port_forwards(&self) -> &PortForwardsApplicationService {
        self.core.port_forwards()
    }

    pub fn monitoring(&self) -> &MonitoringApplicationService {
        self.core.monitoring()
    }

    pub fn scheduler(&self) -> &SchedulerApplicationService {
        self.core.scheduler()
    }

    pub fn realtime(&self) -> &WebSocketService {
        self.core.realtime()
    }

    pub fn workspace_windows(&self) -> &WorkspaceWindowsApplicationService {
        self.core.workspace_windows()
    }

    pub fn workspace_sessions(&self) -> &WorkspaceSessionsApplicationService {
        self.core.workspace_sessions()
    }

    pub fn ai(&self) -> &AiService {
        self.core.ai()
    }

    pub fn desktop_sessions(&self) -> &DesktopSessionsApplicationService {
        &self.desktop_sessions
    }

    pub fn desktop_realtime(&self) -> &DesktopWebSocketService {
        &self.desktop_realtime
    }
}

#[cfg(test)]
mod tests {
    use super::WindowIdentityRegistry;

    #[test]
    fn window_registry_returns_stable_id_per_label() {
        let registry = WindowIdentityRegistry::new();
        let registered = registry.register_window_label("main");
        let looked_up = registry.window_id_for_label("main");
        assert_eq!(registered, looked_up);
        assert!(registered.ends_with(":main"));
    }

    #[test]
    fn window_registry_generates_distinct_ids_for_distinct_labels() {
        let registry = WindowIdentityRegistry::new();
        let first = registry.register_window_label("workspace-window-a");
        let second = registry.register_window_label("workspace-window-b");
        assert_ne!(first, second);
    }

    #[test]
    fn window_registry_releases_label_mapping() {
        let registry = WindowIdentityRegistry::new();
        let window_id = registry.register_window_label("workspace-window-1");
        let released = registry.release_window_label("workspace-window-1");
        assert_eq!(released.as_deref(), Some(window_id.as_str()));
        assert!(registry
            .release_window_label("workspace-window-1")
            .is_none());
    }
}
