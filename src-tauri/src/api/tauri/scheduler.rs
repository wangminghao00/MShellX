use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::services::scheduler::{SchedulerTaskDefinition, SchedulerTaskEvent};

#[tauri::command]
pub async fn scheduler_upsert_task(
    task: SchedulerTaskDefinition,
    app: tauri::AppHandle,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context.scheduler().upsert_task(task, app).await
}

#[tauri::command]
pub async fn scheduler_remove_task(
    task_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context
        .scheduler()
        .remove_task(&normalize_required_string(task_id, "task_id")?)
        .await
}

#[tauri::command]
pub async fn scheduler_run_now(
    task_id: String,
    app: tauri::AppHandle,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context
        .scheduler()
        .run_now(&normalize_required_string(task_id, "task_id")?, app)
        .await
}

#[tauri::command]
pub async fn scheduler_list_tasks(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<SchedulerTaskDefinition>> {
    Ok(context.scheduler().list_tasks())
}

#[tauri::command]
pub async fn scheduler_list_runs(
    task_id: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<SchedulerTaskEvent>> {
    let task_id = task_id
        .map(|value| normalize_required_string(value, "task_id"))
        .transpose()?;
    context.scheduler().list_runs(task_id.as_deref())
}
