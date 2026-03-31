use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile, TransferTaskStatus};

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct RemoteFileSystemProxyService {
    client: Arc<DaemonClient>,
}

impl RemoteFileSystemProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn list_dir(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
    ) -> Result<ApiResponse<Vec<SftpFileInfo>>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_list_dir",
            json!({ "sessionId": session_id, "path": path }),
        )
    }

    pub async fn stat(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
    ) -> Result<ApiResponse<SftpFileInfo>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_stat",
            json!({ "sessionId": session_id, "path": path }),
        )
    }

    pub async fn create_dir(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_create_dir",
            json!({ "sessionId": session_id, "path": path }),
        )
    }

    pub async fn create_file(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_create_file",
            json!({ "sessionId": session_id, "path": path }),
        )
    }

    pub async fn delete(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
        is_dir: bool,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_delete",
            json!({ "sessionId": session_id, "path": path, "isDir": is_dir }),
        )
    }

    pub async fn rename(
        &self,
        locale: ApiLocale,
        session_id: &str,
        old_path: &str,
        new_path: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_rename",
            json!({ "sessionId": session_id, "oldPath": old_path, "newPath": new_path }),
        )
    }

    pub async fn read_file(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
    ) -> Result<ApiResponse<SftpTextFile>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_read_file",
            json!({ "sessionId": session_id, "path": path }),
        )
    }

    pub async fn write_file(
        &self,
        locale: ApiLocale,
        session_id: &str,
        path: &str,
        content: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_write_file",
            json!({ "sessionId": session_id, "path": path, "content": content }),
        )
    }

    pub async fn upload(
        &self,
        locale: ApiLocale,
        session_id: &str,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_upload",
            json!({ "sessionId": session_id, "localPath": local_path, "remotePath": remote_path, "taskId": task_id }),
        )
    }

    pub async fn download(
        &self,
        locale: ApiLocale,
        session_id: &str,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_download",
            json!({ "sessionId": session_id, "remotePath": remote_path, "localPath": local_path, "taskId": task_id }),
        )
    }

    pub async fn cancel_transfer(
        &self,
        locale: ApiLocale,
        session_id: &str,
        task_id: &str,
    ) -> Result<ApiResponse<bool>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_cancel_transfer",
            json!({ "sessionId": session_id, "taskId": task_id }),
        )
    }

    pub fn list_transfer_tasks(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<Vec<TransferTaskStatus>>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_list_transfer_tasks",
            json!({ "sessionId": session_id }),
        )
    }

    pub fn clear_finished_transfers(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<usize>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_clear_finished_transfers",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn download_entries(
        &self,
        locale: ApiLocale,
        session_id: &str,
        remote_paths: &[String],
        local_target_dir: &str,
        task_id_prefix: Option<&str>,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_download_entries",
            json!({ "sessionId": session_id, "remotePaths": remote_paths, "localTargetDir": local_target_dir, "taskIdPrefix": task_id_prefix }),
        )
    }

    pub async fn upload_entries(
        &self,
        locale: ApiLocale,
        session_id: &str,
        local_paths: &[String],
        remote_target_dir: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "remote_fs_upload_entries",
            json!({ "sessionId": session_id, "localPaths": local_paths, "remoteTargetDir": remote_target_dir }),
        )
    }
}
