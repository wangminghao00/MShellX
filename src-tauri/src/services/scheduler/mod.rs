mod execution;
mod storage;
mod types;

use std::sync::Arc;

use dashmap::DashMap;
use tokio::sync::RwLock;
use tokio_cron_scheduler::{Job, JobScheduler};

use crate::core::runtime_session::EphemeralRemoteExecPort;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::services::ConnectionService;
use crate::types::ConnectionProtocol;

use self::execution::execute_task;
use self::storage::{
    delete_run_state, delete_task, list_incomplete_run_states, list_runs, load_tasks, persist_task,
};
pub use self::types::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskEvent,
};

#[derive(Clone)]
pub struct SchedulerService {
    scheduler: Arc<RwLock<Option<JobScheduler>>>,
    jobs: Arc<DashMap<String, uuid::Uuid>>,
    tasks: Arc<DashMap<String, SchedulerTaskDefinition>>,
    connections: ConnectionService,
    remote_exec: Arc<dyn EphemeralRemoteExecPort>,
    realtime: WebSocketService,
}

impl SchedulerService {
    #[must_use]
    pub fn new(
        connections: ConnectionService,
        remote_exec: Arc<dyn EphemeralRemoteExecPort>,
        realtime: WebSocketService,
    ) -> Self {
        Self {
            scheduler: Arc::new(RwLock::new(None)),
            jobs: Arc::new(DashMap::new()),
            tasks: Arc::new(DashMap::new()),
            connections,
            remote_exec,
            realtime,
        }
    }

    pub async fn ensure_started(&self) -> Result<()> {
        if self.scheduler.read().await.is_some() {
            return Ok(());
        }

        let scheduler = JobScheduler::new()
            .await
            .map_err(|error| AppError::Other(format!("Create scheduler failed - {error}")))?;
        scheduler
            .start()
            .await
            .map_err(|error| AppError::Other(format!("Start scheduler failed - {error}")))?;
        *self.scheduler.write().await = Some(scheduler);
        Ok(())
    }

    pub async fn upsert_task(&self, task: SchedulerTaskDefinition) -> Result<()> {
        self.validate_task_connection(&task)?;
        self.ensure_started().await?;
        self.remove_task(&task.id).await?;
        persist_task(&task)?;

        self.tasks.insert(task.id.clone(), task.clone());
        if !task.enabled {
            return Ok(());
        }

        let connections = self.connections.clone();
        let remote_exec = self.remote_exec.clone();
        let realtime = self.realtime.clone();
        let task_clone = task.clone();

        let job = Job::new_async(task.cron_expression.as_str(), move |_id, _lock| {
            let connections = connections.clone();
            let remote_exec = remote_exec.clone();
            let realtime = realtime.clone();
            let task = task_clone.clone();
            Box::pin(async move {
                let _ = execute_task(&connections, remote_exec, &realtime, &task).await;
            })
        })
        .map_err(|error| AppError::Other(format!("Create cron job failed - {error}")))?;

        let guid = job.guid();
        if let Some(scheduler) = self.scheduler.read().await.as_ref() {
            scheduler
                .add(job)
                .await
                .map_err(|error| AppError::Other(format!("Register cron job failed - {error}")))?;
        }

        self.jobs.insert(task.id.clone(), guid);
        Ok(())
    }

    pub async fn remove_task(&self, task_id: &str) -> Result<()> {
        if let Some((_, guid)) = self.jobs.remove(task_id) {
            if let Some(scheduler) = self.scheduler.read().await.as_ref() {
                let _ = scheduler.remove(&guid).await;
            }
        }
        let _ = delete_run_state(task_id);
        delete_task(task_id)?;
        self.tasks.remove(task_id);
        Ok(())
    }

    pub fn list_tasks(&self) -> Vec<SchedulerTaskDefinition> {
        self.tasks
            .iter()
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub async fn run_now(&self, task_id: &str) -> Result<()> {
        let task = self
            .tasks
            .get(task_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::Other(format!("Task not found: {task_id}")))?;
        self.validate_task_connection(&task)?;
        execute_task(
            &self.connections,
            self.remote_exec.clone(),
            &self.realtime,
            &task,
        )
        .await
    }

    pub async fn restore_tasks(&self) -> Result<()> {
        self.ensure_started().await?;
        let tasks = load_tasks()?;
        for task in tasks {
            match self.validate_task_connection(&task) {
                Ok(()) => self.upsert_task(task).await?,
                Err(error) => {
                    log::warn!(
                        "Skip scheduler registration for task {}: {}",
                        task.id,
                        error
                    );
                    self.tasks.insert(task.id.clone(), task);
                }
            }
        }
        let incomplete = list_incomplete_run_states()?;
        for state in incomplete {
            if let Some(task) = self
                .tasks
                .get(&state.task_id)
                .map(|entry| entry.value().clone())
            {
                let connections = self.connections.clone();
                let remote_exec = self.remote_exec.clone();
                let realtime = self.realtime.clone();
                tokio::spawn(async move {
                    let _ = execute_task(&connections, remote_exec, &realtime, &task).await;
                });
            }
        }
        Ok(())
    }

    pub fn list_runs(&self, task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
        list_runs(task_id)
    }

    fn validate_task_connection(&self, task: &SchedulerTaskDefinition) -> Result<()> {
        let config = self.connections.get_runtime_config(&task.connection_id)?;
        if supports_scheduler_protocol(config.protocol) {
            return Ok(());
        }

        Err(AppError::Other(format!(
            "Scheduler only supports SSH or MOSH connections. Task `{}` uses unsupported protocol {}.",
            task.name,
            scheduler_protocol_label(config.protocol)
        )))
    }
}

fn supports_scheduler_protocol(protocol: ConnectionProtocol) -> bool {
    matches!(protocol, ConnectionProtocol::Ssh | ConnectionProtocol::Mosh)
}

fn scheduler_protocol_label(protocol: ConnectionProtocol) -> &'static str {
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

#[cfg(test)]
mod tests {
    use super::supports_scheduler_protocol;
    use crate::types::ConnectionProtocol;

    #[test]
    fn scheduler_only_allows_ssh_backed_protocols() {
        assert!(supports_scheduler_protocol(ConnectionProtocol::Ssh));
        assert!(supports_scheduler_protocol(ConnectionProtocol::Mosh));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Telnet));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Rlogin));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Serial));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Rdp));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Vnc));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Webrtc));
    }
}
