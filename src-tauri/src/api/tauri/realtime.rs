use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketRuntimeConfig;

#[tauri::command]
pub async fn realtime_get_config(
    window: tauri::WebviewWindow,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WebSocketRuntimeConfig>> {
    let api_locale = resolve_api_locale(locale.clone());
    let window_id = context.window_leases().window_id_for_label(window.label());
    ok_proxy(locale, context.realtime().get_config(api_locale, window_id))
}
