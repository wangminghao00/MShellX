use serde_json::Value;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::errors::Result;

#[tauri::command]
pub async fn settings_get_app_config(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Value>> {
    ok_local(locale, context.settings().get_app_config())
}

#[tauri::command]
pub async fn settings_save_app_config(
    value: Value,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Value>> {
    ok_local(locale, context.settings().save_app_config(value))
}
