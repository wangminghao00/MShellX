use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::SystemInfoSnapshot;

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
