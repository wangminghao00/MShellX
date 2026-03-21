use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::services::scheduler::{SchedulerTaskDefinition, SchedulerTaskEvent};

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct SchedulerProxyService {
    client: Arc<DaemonClient>,
}

impl SchedulerProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn upsert_task(
        &self,
        locale: ApiLocale,
        task: SchedulerTaskDefinition,
        _app: tauri::AppHandle,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "scheduler_upsert_task",
            json!({ "task": task }),
        )
    }

    pub async fn remove_task(&self, locale: ApiLocale, task_id: &str) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "scheduler_remove_task",
            json!({ "taskId": task_id }),
        )
    }

    pub async fn run_now(
        &self,
        locale: ApiLocale,
        task_id: &str,
        _app: tauri::AppHandle,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "scheduler_run_now",
            json!({ "taskId": task_id }),
        )
    }

    pub fn list_tasks(
        &self,
        locale: ApiLocale,
    ) -> Result<ApiResponse<Vec<SchedulerTaskDefinition>>> {
        invoke(&self.client, locale, "scheduler_list_tasks", json!({}))
    }

    pub fn list_runs(
        &self,
        locale: ApiLocale,
        task_id: Option<&str>,
    ) -> Result<ApiResponse<Vec<SchedulerTaskEvent>>> {
        invoke(
            &self.client,
            locale,
            "scheduler_list_runs",
            json!({ "taskId": task_id }),
        )
    }
}
