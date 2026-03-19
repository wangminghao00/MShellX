use crate::api::tauri::support::normalize_required_string;
use crate::application::TerminalConnectRequest;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;

#[tauri::command]
pub async fn terminal_sessions_open(
    request: TerminalConnectRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context.terminal_sessions().open(request).await
}

#[tauri::command]
pub async fn terminal_sessions_snapshot(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<TerminalEventSnapshot> {
    context
        .terminal_sessions()
        .snapshot(&normalize_required_string(session_id, "session_id")?)
        .await
}
