use crate::errors::Result;
use crate::services::scheduler::{SchedulerService, SchedulerTaskDefinition, SchedulerTaskEvent};

#[derive(Clone)]
pub struct SchedulerApplicationService {
    inner: SchedulerService,
}

impl SchedulerApplicationService {
    #[must_use]
    pub fn new(inner: SchedulerService) -> Self {
        Self { inner }
    }

    pub async fn upsert_task(
        &self,
        task: SchedulerTaskDefinition,
        app: tauri::AppHandle,
    ) -> Result<()> {
        self.inner.upsert_task(task, app).await
    }

    pub async fn remove_task(&self, task_id: &str) -> Result<()> {
        self.inner.remove_task(task_id).await
    }

    pub async fn run_now(&self, task_id: &str, app: tauri::AppHandle) -> Result<()> {
        self.inner.run_now(task_id, app).await
    }

    pub fn list_tasks(&self) -> Vec<SchedulerTaskDefinition> {
        self.inner.list_tasks()
    }

    pub fn list_runs(&self, task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
        self.inner.list_runs(task_id)
    }

    pub async fn restore_tasks(&self, app: tauri::AppHandle) -> Result<()> {
        self.inner.restore_tasks(app).await
    }
}
