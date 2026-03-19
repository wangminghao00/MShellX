use crate::api::tauri::support::normalize_required_string;
use crate::application::{OpenSessionRequest, RuntimeDesktopPreferences};
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::errors::Result;
use crate::types::{StartupVncViewerCliLaunchResultDto, StartupVncViewerCliRequestDto};

#[tauri::command]
pub async fn runtime_sessions_open_connection(
    connection_id: String,
    desktop_preferences: Option<RuntimeDesktopPreferences>,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context
        .runtime_sessions()
        .open_connection(
            &normalize_required_string(connection_id, "connection_id")?,
            desktop_preferences,
        )
        .await
}

#[tauri::command]
pub async fn runtime_sessions_open(
    request: OpenSessionRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context.runtime_sessions().open_session(request).await
}

#[tauri::command]
pub async fn runtime_sessions_close(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context
        .runtime_sessions()
        .close(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn runtime_sessions_reconnect(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context
        .runtime_sessions()
        .reconnect(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn runtime_sessions_get(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context
        .runtime_sessions()
        .get(&normalize_required_string(session_id, "session_id")?)
}

#[tauri::command]
pub async fn runtime_sessions_list(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<RuntimeSessionDescriptor>> {
    Ok(context.runtime_sessions().list())
}

#[tauri::command]
pub async fn runtime_sessions_peek_startup_vnc_cli_request(
    context: tauri::State<'_, AppContext>,
) -> Result<Option<StartupVncViewerCliRequestDto>> {
    context.runtime_sessions().peek_startup_vnc_cli_request()
}

#[tauri::command]
pub async fn runtime_sessions_launch_startup_vnc_cli_request(
    context: tauri::State<'_, AppContext>,
) -> Result<Option<StartupVncViewerCliLaunchResultDto>> {
    context
        .runtime_sessions()
        .launch_startup_vnc_cli_request()
        .await
}
