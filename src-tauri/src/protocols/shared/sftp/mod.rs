//! Shared SFTP operations reused by protocol-specific providers.

mod ops;
mod progress;
mod provider;
mod queue;
mod retry;
mod transfer;
mod types;

use tauri::AppHandle;

use crate::errors::Result;

pub use provider::SftpProvider;
pub use queue::{TransferQueue, TransferStatus, TransferTaskStatus};
pub use transfer::cancel_transfer;
pub use types::{SftpFileInfo, SftpTextFile};

pub async fn list_dir<P>(provider: &P, session_id: &str, path: &str) -> Result<Vec<SftpFileInfo>>
where
    P: SftpProvider + Sync,
{
    ops::list_dir(provider, session_id, path).await
}

pub async fn stat<P>(provider: &P, session_id: &str, path: &str) -> Result<SftpFileInfo>
where
    P: SftpProvider + Sync,
{
    ops::stat(provider, session_id, path).await
}

pub async fn create_dir<P>(provider: &P, session_id: &str, path: &str) -> Result<()>
where
    P: SftpProvider + Sync,
{
    ops::create_dir(provider, session_id, path).await
}

pub async fn create_file<P>(provider: &P, session_id: &str, path: &str) -> Result<()>
where
    P: SftpProvider + Sync,
{
    ops::create_file(provider, session_id, path).await
}

pub async fn delete<P>(provider: &P, session_id: &str, path: &str, is_dir: bool) -> Result<()>
where
    P: SftpProvider + Sync,
{
    ops::delete(provider, session_id, path, is_dir).await
}

pub async fn rename<P>(provider: &P, session_id: &str, old_path: &str, new_path: &str) -> Result<()>
where
    P: SftpProvider + Sync,
{
    ops::rename(provider, session_id, old_path, new_path).await
}

pub async fn read_file<P>(provider: &P, session_id: &str, path: &str) -> Result<SftpTextFile>
where
    P: SftpProvider + Sync,
{
    ops::read_file(provider, session_id, path).await
}

pub async fn write_file<P>(
    provider: &P,
    session_id: &str,
    path: &str,
    content: &str,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    ops::write_file(provider, session_id, path, content).await
}

pub async fn upload<P>(
    provider: &P,
    session_id: &str,
    local_path: &str,
    remote_path: &str,
    task_id: Option<&str>,
    app: AppHandle,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    transfer::upload(provider, session_id, local_path, remote_path, task_id, app).await
}

pub async fn download<P>(
    provider: &P,
    session_id: &str,
    remote_path: &str,
    local_path: &str,
    task_id: Option<&str>,
    app: AppHandle,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    transfer::download(provider, session_id, remote_path, local_path, task_id, app).await
}
