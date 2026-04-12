use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_empty, ok_local};
use crate::bootstrap::AppContext;
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::{AppError, Result};

#[tauri::command]
pub async fn terminal_write(
    terminal_session_id: String,
    data: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let terminal_session_id =
        normalize_required_string(terminal_session_id, "terminal_session_id")?;
    if data.is_empty() {
        return Err(AppError::InvalidArgumentRequired("data"));
    }
    ok_empty(
        locale,
        context
            .runtime_sessions()
            .terminal_write(&terminal_session_id, &data)
            .await,
    )
}

#[tauri::command]
pub async fn terminal_resize(
    terminal_session_id: String,
    rows: u16,
    cols: u16,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let terminal_session_id =
        normalize_required_string(terminal_session_id, "terminal_session_id")?;
    if rows == 0 {
        return Err(AppError::InvalidArgumentPositive("rows"));
    }
    if cols == 0 {
        return Err(AppError::InvalidArgumentPositive("cols"));
    }
    ok_empty(
        locale,
        context
            .runtime_sessions()
            .terminal_resize(&terminal_session_id, rows, cols)
            .await,
    )
}

#[tauri::command]
pub async fn terminal_snapshot(
    terminal_session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<TerminalEventSnapshot>> {
    let terminal_session_id =
        normalize_required_string(terminal_session_id, "terminal_session_id")?;
    ok_local(
        locale,
        context
            .runtime_sessions()
            .terminal_snapshot(&terminal_session_id)
            .await,
    )
}
