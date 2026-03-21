use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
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
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.scheduler().upsert_task(api_locale, task, app).await,
    )
}

#[tauri::command]
pub async fn scheduler_remove_task(
    task_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.scheduler().remove_task(api_locale, &task_id).await,
    )
}

#[tauri::command]
pub async fn scheduler_run_now(
    task_id: String,
    app: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.scheduler().run_now(api_locale, &task_id, app).await,
    )
}

#[tauri::command]
pub async fn scheduler_list_tasks(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SchedulerTaskDefinition>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.scheduler().list_tasks(api_locale))
}

#[tauri::command]
pub async fn scheduler_list_runs(
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SchedulerTaskEvent>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .scheduler()
            .list_runs(api_locale, task_id.as_deref()),
    )
}
