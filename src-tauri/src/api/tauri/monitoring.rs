use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{MonitorSummarySnapshot, ProcessDetailPage, SystemInfoSnapshot};

#[tauri::command]
pub async fn monitoring_kill_process(
    session_id: String,
    pid: u32,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<bool>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .monitoring()
            .kill_process(api_locale, &session_id, pid)
            .await,
    )
}

#[tauri::command]
pub async fn monitoring_get_local_system_info(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<SystemInfoSnapshot>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.monitoring().get_local_system_info(api_locale),
    )
}

#[tauri::command]
pub async fn monitoring_get_remote_summary(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<MonitorSummarySnapshot>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.monitoring().get_remote_summary(api_locale, &session_id).await,
    )
}

#[tauri::command]
pub async fn monitoring_get_remote_system_info(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<SystemInfoSnapshot>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .monitoring()
            .get_remote_system_info(api_locale, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn monitoring_get_remote_process_detail(
    session_id: String,
    query: Option<String>,
    sort_key: Option<String>,
    sort_direction: Option<String>,
    status_filter: Option<String>,
    page: Option<u32>,
    page_size: Option<u32>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ProcessDetailPage>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .monitoring()
            .get_remote_process_detail(
                api_locale,
                &session_id,
                query.as_deref(),
                sort_key.as_deref(),
                sort_direction.as_deref(),
                status_filter.as_deref(),
                page,
                page_size,
            )
            .await,
    )
}
