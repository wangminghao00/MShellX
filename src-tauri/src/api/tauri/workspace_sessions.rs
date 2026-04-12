use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_empty, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{WorkspaceSessionCloseScope, WorkspaceSessionDescriptor};

#[tauri::command]
pub async fn workspace_sessions_open(
    connection_id: String,
    password_override: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceSessionDescriptor>> {
    let connection_id = normalize_required_string(connection_id, "connection_id")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .open(&connection_id, password_override.as_deref())
            .await,
    )
}

#[tauri::command]
pub async fn workspace_sessions_close(
    workspace_session_id: String,
    scope: Option<WorkspaceSessionCloseScope>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let workspace_session_id =
        normalize_required_string(workspace_session_id, "workspace_session_id")?;
    let scope = scope.unwrap_or_default();
    let close_result = match scope {
        WorkspaceSessionCloseScope::All => {
            context
                .workspace_sessions()
                .close_workspace(&workspace_session_id)
                .await
        }
        WorkspaceSessionCloseScope::Terminal => {
            context
                .workspace_sessions()
                .disconnect_terminal(&workspace_session_id)
                .await
        }
        WorkspaceSessionCloseScope::Transfer => {
            context
                .workspace_sessions()
                .close(&workspace_session_id, WorkspaceSessionCloseScope::Transfer)
                .await
        }
    };
    ok_empty(locale, close_result)
}

#[tauri::command]
pub async fn workspace_sessions_reopen_terminal(
    workspace_session_id: String,
    password_override: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceSessionDescriptor>> {
    let workspace_session_id =
        normalize_required_string(workspace_session_id, "workspace_session_id")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .reopen_terminal(&workspace_session_id, password_override.as_deref())
            .await,
    )
}
