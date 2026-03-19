mod execution;
mod storage;
mod types;

use std::sync::Arc;

use dashmap::DashMap;
use tauri::AppHandle;
use tokio::sync::RwLock;
use tokio_cron_scheduler::{Job, JobScheduler};

use crate::core::runtime_session::EphemeralRemoteExecPort;
use crate::errors::{AppError, Result};
use crate::services::ConnectionService;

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
}

impl SchedulerService {
    #[must_use]
    pub fn new(
        connections: ConnectionService,
        remote_exec: Arc<dyn EphemeralRemoteExecPort>,
    ) -> Self {
        Self {
            scheduler: Arc::new(RwLock::new(None)),
            jobs: Arc::new(DashMap::new()),
            tasks: Arc::new(DashMap::new()),
            connections,
            remote_exec,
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

    pub async fn upsert_task(&self, task: SchedulerTaskDefinition, app: AppHandle) -> Result<()> {
        self.ensure_started().await?;
        self.remove_task(&task.id).await?;
        persist_task(&task)?;

        self.tasks.insert(task.id.clone(), task.clone());
        if !task.enabled {
            return Ok(());
        }

        let connections = self.connections.clone();
        let remote_exec = self.remote_exec.clone();
        let task_clone = task.clone();
        let app_clone = app.clone();

        let job = Job::new_async(task.cron_expression.as_str(), move |_id, _lock| {
            let connections = connections.clone();
            let remote_exec = remote_exec.clone();
            let task = task_clone.clone();
            let app = app_clone.clone();
            Box::pin(async move {
                let _ = execute_task(&connections, remote_exec, &task, &app).await;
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

    pub async fn run_now(&self, task_id: &str, app: AppHandle) -> Result<()> {
        let task = self
            .tasks
            .get(task_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::Other(format!("Task not found: {task_id}")))?;
        execute_task(&self.connections, self.remote_exec.clone(), &task, &app).await
    }

    pub async fn restore_tasks(&self, app: AppHandle) -> Result<()> {
        self.ensure_started().await?;
        let tasks = load_tasks()?;
        for task in tasks {
            self.upsert_task(task, app.clone()).await?;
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
                let app_handle = app.clone();
                tokio::spawn(async move {
                    let _ = execute_task(&connections, remote_exec, &task, &app_handle).await;
                });
            }
        }
        Ok(())
    }

    pub fn list_runs(&self, task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
        list_runs(task_id)
    }
}
