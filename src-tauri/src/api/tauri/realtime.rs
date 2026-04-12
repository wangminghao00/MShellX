use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketRuntimeConfig;

#[tauri::command]
pub async fn realtime_get_config(
    window: tauri::WebviewWindow,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WebSocketRuntimeConfig>> {
    let window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(locale, context.realtime().get_config(window_id).await)
}
