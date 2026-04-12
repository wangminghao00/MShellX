use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::services::scheduler::{SchedulerTaskDefinition, SchedulerTaskEvent};

#[tauri::command]
pub async fn scheduler_upsert_task(
    task: SchedulerTaskDefinition,
    app: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let _app = app;
    ok_local(locale, context.scheduler().upsert_task(task).await)
}

#[tauri::command]
pub async fn scheduler_remove_task(
    task_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.scheduler().remove_task(&task_id).await)
}

#[tauri::command]
pub async fn scheduler_run_now(
    task_id: String,
    app: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let _app = app;
    ok_local(locale, context.scheduler().run_now(&task_id).await)
}

#[tauri::command]
pub async fn scheduler_list_tasks(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SchedulerTaskDefinition>>> {
    ok_local(locale, Ok(context.scheduler().list_tasks()))
}

#[tauri::command]
pub async fn scheduler_list_runs(
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SchedulerTaskEvent>>> {
    ok_local(locale, context.scheduler().list_runs(task_id.as_deref()))
}
