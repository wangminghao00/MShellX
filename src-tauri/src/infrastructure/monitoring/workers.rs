use crate::errors::Result;
use tokio::sync::watch;

use super::SystemMonitor;

impl SystemMonitor {
    pub async fn stop_process_monitoring(&self, session_id: &str) -> Result<()> {
        Self::stop_worker(&self.process_workers, session_id);
        Ok(())
    }

    pub async fn stop_system_info_monitoring(&self, session_id: &str) -> Result<()> {
        Self::stop_worker(&self.system_info_workers, session_id);
        self.clear_session_resources(session_id);
        Ok(())
    }

    pub async fn stop_session_monitoring(&self, session_id: &str) -> Result<()> {
        Self::stop_worker(&self.process_workers, session_id);
        Self::stop_worker(&self.system_info_workers, session_id);
        self.clear_session_resources(session_id);
        Ok(())
    }

    fn stop_worker(workers: &dashmap::DashMap<String, watch::Sender<bool>>, session_id: &str) {
        if let Some((_, sender)) = workers.remove(session_id) {
            let _ = sender.send(true);
        }
    }

    fn clear_session_resources(&self, session_id: &str) {
        self.remote_cpu_snapshots.remove(session_id);
        self.remote_host_flavors.remove(session_id);
    }
}
