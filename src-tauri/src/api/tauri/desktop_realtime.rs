use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::infrastructure::desktop_realtime::DesktopWebSocketRuntimeConfig;

#[tauri::command]
pub async fn desktop_realtime_config(
    window: tauri::WebviewWindow,
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopWebSocketRuntimeConfig>> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    let window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(
        locale,
        context
            .desktop_realtime()
            .get_config(window_id, session_id)
            .await,
    )
}
