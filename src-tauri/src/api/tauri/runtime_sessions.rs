use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::errors::Result;

#[tauri::command]
pub async fn runtime_sessions_get(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ok_local(locale, context.runtime_sessions().get(&session_id))
}

#[tauri::command]
pub async fn runtime_sessions_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<RuntimeSessionDescriptor>>> {
    ok_local(locale, Ok(context.runtime_sessions().list()))
}
