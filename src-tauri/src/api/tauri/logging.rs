use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::logging::LogEntry;

#[tauri::command]
pub async fn logs_get(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<LogEntry>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.logging().list(api_locale))
}

#[tauri::command]
pub async fn logs_clear(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.logging().clear(api_locale))
}

#[tauri::command]
pub async fn logs_set_enabled(
    enabled: bool,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.logging().set_enabled(api_locale, enabled))
}
