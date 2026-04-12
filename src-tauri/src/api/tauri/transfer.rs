use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::TransferTaskSnapshot;

#[tauri::command]
pub async fn transfer_upload(
    transfer_session_id: String,
    local_path: String,
    remote_path: String,
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    let local_path = normalize_required_string(local_path, "local_path")?;
    let remote_path = normalize_required_string(remote_path, "remote_path")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .upload(
                &transfer_session_id,
                &local_path,
                &remote_path,
                task_id.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn transfer_download(
    transfer_session_id: String,
    remote_path: String,
    local_path: String,
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    let remote_path = normalize_required_string(remote_path, "remote_path")?;
    let local_path = normalize_required_string(local_path, "local_path")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .download(
                &transfer_session_id,
                &remote_path,
                &local_path,
                task_id.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn transfer_upload_entries(
    transfer_session_id: String,
    local_paths: Vec<String>,
    remote_target_dir: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    let remote_target_dir = normalize_required_string(remote_target_dir, "remote_target_dir")?;
    if local_paths.is_empty() {
        return ok_local(locale, Ok(()));
    }
    ok_local(
        locale,
        context
            .workspace_sessions()
            .upload_entries(&transfer_session_id, &local_paths, &remote_target_dir)
            .await,
    )
}

#[tauri::command]
pub async fn transfer_download_entries(
    transfer_session_id: String,
    remote_paths: Vec<String>,
    local_target_dir: String,
    task_id_prefix: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    let local_target_dir = normalize_required_string(local_target_dir, "local_target_dir")?;
    if remote_paths.is_empty() {
        return ok_local(locale, Ok(()));
    }
    ok_local(
        locale,
        context
            .workspace_sessions()
            .download_entries(
                &transfer_session_id,
                &remote_paths,
                &local_target_dir,
                task_id_prefix.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn transfer_cancel(
    transfer_session_id: String,
    task_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<bool>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    let task_id = normalize_required_string(task_id, "task_id")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .cancel_transfer(&transfer_session_id, &task_id)
            .await,
    )
}

#[tauri::command]
pub async fn transfer_list(
    transfer_session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<TransferTaskSnapshot>>> {
    let transfer_session_id =
        normalize_required_string(transfer_session_id, "transfer_session_id")?;
    ok_local(
        locale,
        context
            .workspace_sessions()
            .list_transfers(&transfer_session_id),
    )
}
