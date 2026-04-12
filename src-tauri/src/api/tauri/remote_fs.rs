use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile};

#[tauri::command]
pub async fn remote_fs_list_dir(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SftpFileInfo>>> {
    ok_local(
        locale,
        context.remote_fs().list_dir(&session_id, &path).await,
    )
}

#[tauri::command]
pub async fn remote_fs_stat(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<SftpFileInfo>> {
    ok_local(locale, context.remote_fs().stat(&session_id, &path).await)
}

#[tauri::command]
pub async fn remote_fs_create_dir(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        context.remote_fs().create_dir(&session_id, &path).await,
    )
}

#[tauri::command]
pub async fn remote_fs_create_file(
    session_id: String,
    path: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        context.remote_fs().create_file(&session_id, &path).await,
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
    ok_local(
        locale,
        context.remote_fs().delete(&session_id, &path, is_dir).await,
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
    ok_local(
        locale,
        context
            .remote_fs()
            .rename(&session_id, &old_path, &new_path)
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
    ok_local(
        locale,
        context.remote_fs().read_file(&session_id, &path).await,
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
    ok_local(
        locale,
        context
            .remote_fs()
            .write_file(&session_id, &path, &content)
            .await,
    )
}

#[tauri::command]
pub async fn remote_fs_clear_finished_transfers(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<usize>> {
    ok_local(
        locale,
        context.remote_fs().clear_finished_transfers(&session_id),
    )
}
