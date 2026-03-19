use crate::api::tauri::support::{ensure_non_blank, normalize_required_string};
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RemoteExecResult;
use crate::errors::Result;

#[tauri::command]
pub async fn remote_exec_run(
    session_id: String,
    command: String,
    context: tauri::State<'_, AppContext>,
) -> Result<RemoteExecResult> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&command, "command")?;
    context.remote_exec().run(&session_id, &command).await
}
