use tauri::AppHandle;

use crate::errors::Result;
use crate::protocols::shared::sftp::{self, SftpFileInfo, SftpTextFile};

use super::client::SshClient;

pub(crate) async fn sftp_list_dir(
    client: &SshClient,
    session_id: &str,
    path: &str,
) -> Result<Vec<SftpFileInfo>> {
    sftp::list_dir(client, session_id, path).await
}

pub(crate) async fn sftp_stat(
    client: &SshClient,
    session_id: &str,
    path: &str,
) -> Result<SftpFileInfo> {
    sftp::stat(client, session_id, path).await
}

pub(crate) async fn sftp_create_dir(
    client: &SshClient,
    session_id: &str,
    path: &str,
) -> Result<()> {
    sftp::create_dir(client, session_id, path).await
}

pub(crate) async fn sftp_create_file(
    client: &SshClient,
    session_id: &str,
    path: &str,
) -> Result<()> {
    sftp::create_file(client, session_id, path).await
}

pub(crate) async fn sftp_delete(
    client: &SshClient,
    session_id: &str,
    path: &str,
    is_dir: bool,
) -> Result<()> {
    sftp::delete(client, session_id, path, is_dir).await
}

pub(crate) async fn sftp_rename(
    client: &SshClient,
    session_id: &str,
    old_path: &str,
    new_path: &str,
) -> Result<()> {
    sftp::rename(client, session_id, old_path, new_path).await
}

pub(crate) async fn sftp_read_file(
    client: &SshClient,
    session_id: &str,
    path: &str,
) -> Result<SftpTextFile> {
    sftp::read_file(client, session_id, path).await
}

pub(crate) async fn sftp_write_file(
    client: &SshClient,
    session_id: &str,
    path: &str,
    content: &str,
) -> Result<()> {
    sftp::write_file(client, session_id, path, content).await
}

pub(crate) async fn sftp_upload(
    client: &SshClient,
    session_id: &str,
    local_path: &str,
    remote_path: &str,
    task_id: Option<&str>,
    app: AppHandle,
) -> Result<()> {
    sftp::upload(client, session_id, local_path, remote_path, task_id, app).await
}

pub(crate) async fn sftp_download(
    client: &SshClient,
    session_id: &str,
    remote_path: &str,
    local_path: &str,
    task_id: Option<&str>,
    app: AppHandle,
) -> Result<()> {
    sftp::download(client, session_id, remote_path, local_path, task_id, app).await
}
