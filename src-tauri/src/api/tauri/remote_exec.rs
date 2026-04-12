use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RemoteExecResult;
use crate::errors::Result;

#[tauri::command]
pub async fn remote_exec_run(
    session_id: String,
    command: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RemoteExecResult>> {
    ok_local(
        locale,
        context.remote_exec().run(&session_id, &command).await,
    )
}
