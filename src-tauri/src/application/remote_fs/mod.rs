mod batch;
mod delete;
mod errors;
mod path;

#[cfg(test)]
mod tests;

use std::path::{Path, PathBuf};

use tokio::fs;

use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile};

use self::batch::{
    collect_download_tasks, collect_upload_tasks, ensure_remote_dir, run_download_tasks,
    run_upload_tasks,
};
use self::delete::delete_remote_entry_tree;
use self::errors::transfer_error;
use self::path::{ensure_absolute_local_path, sanitize_download_target_path};

#[derive(Clone)]
pub struct RemoteFileSystemApplicationService {
    registry: RuntimeSessionRegistry,
}

impl RemoteFileSystemApplicationService {
    #[must_use]
    pub fn new(registry: RuntimeSessionRegistry) -> Self {
        Self { registry }
    }

    pub async fn list_dir(&self, session_id: &str, path: &str) -> Result<Vec<SftpFileInfo>> {
        self.registry.remote_fs(session_id)?.list_dir(path).await
    }

    pub async fn stat(&self, session_id: &str, path: &str) -> Result<SftpFileInfo> {
        self.registry.remote_fs(session_id)?.stat(path).await
    }

    pub async fn create_dir(&self, session_id: &str, path: &str) -> Result<()> {
        self.registry.remote_fs(session_id)?.create_dir(path).await
    }

    pub async fn create_file(&self, session_id: &str, path: &str) -> Result<()> {
        self.registry.remote_fs(session_id)?.create_file(path).await
    }

    pub async fn delete(&self, session_id: &str, path: &str, is_dir: bool) -> Result<()> {
        let remote_fs = self.registry.remote_fs(session_id)?;
        delete_remote_entry_tree(remote_fs, path, is_dir).await
    }

    pub async fn rename(&self, session_id: &str, old_path: &str, new_path: &str) -> Result<()> {
        self.registry
            .remote_fs(session_id)?
            .rename(old_path, new_path)
            .await
    }

    pub async fn read_file(&self, session_id: &str, path: &str) -> Result<SftpTextFile> {
        self.registry.remote_fs(session_id)?.read_file(path).await
    }

    pub async fn write_file(&self, session_id: &str, path: &str, content: &str) -> Result<()> {
        self.registry
            .remote_fs(session_id)?
            .write_file(path, content)
            .await
    }

    pub async fn upload(
        &self,
        session_id: &str,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        self.registry
            .remote_fs(session_id)?
            .upload(local_path, remote_path, task_id)
            .await
    }

    pub async fn download(
        &self,
        session_id: &str,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        let local_path = sanitize_download_target_path(Path::new(local_path));
        ensure_absolute_local_path(&local_path, "local_path")?;
        self.registry
            .remote_fs(session_id)?
            .download(remote_path, local_path.to_string_lossy().as_ref(), task_id)
            .await
    }

    pub async fn cancel_transfer(&self, session_id: &str, task_id: &str) -> Result<bool> {
        let _ = self.registry.remote_fs(session_id)?;
        crate::protocols::shared::sftp::cancel_transfer(session_id, task_id)
    }

    pub fn clear_finished_transfers(&self, session_id: &str) -> Result<usize> {
        let memory_removed = self
            .registry
            .remote_fs(session_id)?
            .clear_finished_transfers()?;
        let db_removed = crate::db::execute(
            "DELETE FROM transfer_task_state
             WHERE session_id = ?1 AND status IN ('completed', 'failed', 'canceled')",
            rusqlite::params![session_id],
        )?;
        Ok(memory_removed + db_removed)
    }

    pub async fn download_entries(
        &self,
        session_id: &str,
        remote_paths: &[String],
        local_target_dir: &str,
        task_id_prefix: Option<&str>,
    ) -> Result<()> {
        let remote_fs = self.registry.remote_fs(session_id)?;
        let local_target_dir = PathBuf::from(local_target_dir);
        ensure_absolute_local_path(&local_target_dir, "local_target_dir")?;
        fs::create_dir_all(&local_target_dir)
            .await
            .map_err(|error| transfer_error("Prepare batch download directory failed", error))?;
        let tasks = collect_download_tasks(
            remote_fs.clone(),
            remote_paths,
            &local_target_dir,
            task_id_prefix,
        )
        .await?;
        run_download_tasks(remote_fs, tasks).await?;
        Ok(())
    }

    pub async fn upload_entries(
        &self,
        session_id: &str,
        local_paths: &[String],
        remote_target_dir: &str,
    ) -> Result<()> {
        let remote_fs = self.registry.remote_fs(session_id)?;
        ensure_remote_dir(remote_fs.clone(), remote_target_dir).await?;
        let tasks = collect_upload_tasks(remote_fs.clone(), local_paths, remote_target_dir).await?;
        run_upload_tasks(remote_fs, tasks).await?;
        Ok(())
    }

    pub fn restore_transfer_state(&self) -> Result<usize> {
        let now = crate::utils::unix_timestamp_ms() as i64;
        crate::db::execute(
            "UPDATE transfer_task_state
             SET status = 'failed',
                 error = CASE
                   WHEN trim(error) = '' THEN 'Transfer interrupted by previous shutdown'
                   ELSE error
                 END,
                 updated_at = ?1
             WHERE status = 'running'",
            rusqlite::params![now],
        )
    }
}
