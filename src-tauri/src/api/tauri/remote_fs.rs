use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile, TransferTaskStatus};

#[tauri::command]
pub async fn remote_fs_list_dir(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SftpFileInfo>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .list_dir(api_locale, &session_id, &path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_stat(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<SftpFileInfo>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .stat(api_locale, &session_id, &path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_create_dir(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .create_dir(api_locale, &session_id, &path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_create_file(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .create_file(api_locale, &session_id, &path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_delete(
    session_id: String,
    path: String,
    is_dir: bool,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .delete(api_locale, &session_id, &path, is_dir)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_rename(
    session_id: String,
    old_path: String,
    new_path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .rename(api_locale, &session_id, &old_path, &new_path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_read_file(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<SftpTextFile>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .read_file(api_locale, &session_id, &path)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_write_file(
    session_id: String,
    path: String,
    content: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .write_file(api_locale, &session_id, &path, &content)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_upload(
    session_id: String,
    local_path: String,
    remote_path: String,
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .upload(
                api_locale,
                &session_id,
                &local_path,
                &remote_path,
                task_id.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_upload_entries(
    session_id: String,
    local_paths: Vec<String>,
    remote_target_dir: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .upload_entries(api_locale, &session_id, &local_paths, &remote_target_dir)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_download(
    session_id: String,
    remote_path: String,
    local_path: String,
    task_id: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .download(
                api_locale,
                &session_id,
                &remote_path,
                &local_path,
                task_id.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_download_entries(
    session_id: String,
    remote_paths: Vec<String>,
    local_target_dir: String,
    task_id_prefix: Option<String>,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .download_entries(
                api_locale,
                &session_id,
                &remote_paths,
                &local_target_dir,
                task_id_prefix.as_deref(),
            )
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_cancel_transfer(
    session_id: String,
    task_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<bool>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .cancel_transfer(api_locale, &session_id, &task_id)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_list_transfer_tasks(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<TransferTaskStatus>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .list_transfer_tasks(api_locale, &session_id),
    )
}

#[tauri::command]
pub async fn remote_fs_clear_finished_transfers(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<usize>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .remote_fs()
            .clear_finished_transfers(api_locale, &session_id),
    )
}
