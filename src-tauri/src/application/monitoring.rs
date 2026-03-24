use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::Result;
use crate::infrastructure::monitoring::SystemMonitor;
use crate::types::SystemInfoSnapshot;

#[derive(Clone)]
pub struct MonitoringApplicationService {
    monitor: SystemMonitor,
    registry: RuntimeSessionRegistry,
}

impl MonitoringApplicationService {
    #[must_use]
    pub fn new(monitor: SystemMonitor, registry: RuntimeSessionRegistry) -> Self {
        Self { monitor, registry }
    }

    pub async fn stop_session_monitoring(&self, session_id: &str) -> Result<()> {
        self.monitor.stop_session_monitoring(session_id).await
    }

    pub async fn kill_process(&self, session_id: &str, pid: u32) -> Result<bool> {
        let remote_exec = self.registry.remote_exec(session_id)?;
        self.monitor
            .kill_remote_process(remote_exec.as_ref(), session_id, pid)
            .await
    }

    pub fn get_local_system_info(&self) -> Result<SystemInfoSnapshot> {
        self.monitor.refresh_local()?;
        self.monitor.get_local_system_info()
    }
}
