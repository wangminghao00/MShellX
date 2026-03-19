use crate::api::tauri::support::{ensure_non_blank, normalize_required_string};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, TransferTaskStatus};

#[tauri::command]
pub async fn remote_fs_list_dir(
    session_id: String,
    path: String,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<SftpFileInfo>> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&path, "path")?;
    context.remote_fs().list_dir(&session_id, &path).await
}

#[tauri::command]
pub async fn remote_fs_stat(
    session_id: String,
    path: String,
    context: tauri::State<'_, AppContext>,
) -> Result<SftpFileInfo> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&path, "path")?;
    context.remote_fs().stat(&session_id, &path).await
}

#[tauri::command]
pub async fn remote_fs_create_dir(
    session_id: String,
    path: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&path, "path")?;
    context.remote_fs().create_dir(&session_id, &path).await
}

#[tauri::command]
pub async fn remote_fs_delete(
    session_id: String,
    path: String,
    is_dir: bool,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&path, "path")?;
    context.remote_fs().delete(&session_id, &path, is_dir).await
}

#[tauri::command]
pub async fn remote_fs_rename(
    session_id: String,
    old_path: String,
    new_path: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&old_path, "old_path")?;
    ensure_non_blank(&new_path, "new_path")?;
    context
        .remote_fs()
        .rename(&session_id, &old_path, &new_path)
        .await
}

#[tauri::command]
pub async fn remote_fs_upload(
    session_id: String,
    local_path: String,
    remote_path: String,
    task_id: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&local_path, "local_path")?;
    ensure_non_blank(&remote_path, "remote_path")?;
    context
        .remote_fs()
        .upload(&session_id, &local_path, &remote_path, task_id.as_deref())
        .await
}

#[tauri::command]
pub async fn remote_fs_upload_entries(
    session_id: String,
    local_paths: Vec<String>,
    remote_target_dir: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&remote_target_dir, "remote_target_dir")?;
    if local_paths.is_empty() {
        return Ok(());
    }
    context
        .remote_fs()
        .upload_entries(&session_id, &local_paths, &remote_target_dir)
        .await
}

#[tauri::command]
pub async fn remote_fs_download(
    session_id: String,
    remote_path: String,
    local_path: String,
    task_id: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&remote_path, "remote_path")?;
    ensure_non_blank(&local_path, "local_path")?;
    context
        .remote_fs()
        .download(&session_id, &remote_path, &local_path, task_id.as_deref())
        .await
}

#[tauri::command]
pub async fn remote_fs_download_entries(
    session_id: String,
    remote_paths: Vec<String>,
    local_target_dir: String,
    task_id_prefix: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    ensure_non_blank(&local_target_dir, "local_target_dir")?;
    if remote_paths.is_empty() {
        return Ok(());
    }
    context
        .remote_fs()
        .download_entries(
            &session_id,
            &remote_paths,
            &local_target_dir,
            task_id_prefix.as_deref(),
        )
        .await
}

#[tauri::command]
pub async fn remote_fs_cancel_transfer(
    session_id: String,
    task_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<bool> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    let task_id = normalize_required_string(task_id, "task_id")?;
    context
        .remote_fs()
        .cancel_transfer(&session_id, &task_id)
        .await
}

#[tauri::command]
pub async fn remote_fs_list_transfer_tasks(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<TransferTaskStatus>> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    context.remote_fs().list_transfer_tasks(&session_id)
}

#[tauri::command]
pub async fn remote_fs_clear_finished_transfers(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<usize> {
    let session_id = normalize_required_string(session_id, "session_id")?;
    context.remote_fs().clear_finished_transfers(&session_id)
}
