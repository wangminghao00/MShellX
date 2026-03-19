use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketRuntimeConfig;

#[tauri::command]
pub async fn realtime_get_config(
    window: tauri::WebviewWindow,
    context: tauri::State<'_, AppContext>,
) -> Result<WebSocketRuntimeConfig> {
    context
        .realtime()
        .get_config(window.label().to_string())
        .await
}
