use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpFileInfo, TransferStatus, TransferTaskStatus};
use std::path::{Path, PathBuf};
use tokio::fs;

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
        self.registry
            .remote_fs(session_id)?
            .download(remote_path, local_path, task_id)
            .await
    }

    pub async fn cancel_transfer(&self, session_id: &str, task_id: &str) -> Result<bool> {
        let _ = self.registry.remote_fs(session_id)?;
        Ok(crate::protocols::shared::sftp::cancel_transfer(task_id))
    }

    pub fn list_transfer_tasks(&self, session_id: &str) -> Result<Vec<TransferTaskStatus>> {
        let tasks = self.registry.remote_fs(session_id)?.list_transfer_tasks()?;
        let marker = format!(":{session_id}:");
        let mut results = tasks
            .into_iter()
            .filter(|task| task.task_id.contains(&marker))
            .collect::<Vec<_>>();

        let persisted = crate::db::query_list(
            "SELECT task_id, status
             FROM transfer_task_state
             WHERE session_id = ?1
             ORDER BY updated_at DESC
             LIMIT 50",
            rusqlite::params![session_id],
            |row| {
                let status = match row.get::<_, String>(1)?.as_str() {
                    "pending" => TransferStatus::Pending,
                    "running" => TransferStatus::Running,
                    "completed" => TransferStatus::Completed,
                    "failed" => TransferStatus::Failed,
                    "canceled" => TransferStatus::Canceled,
                    _ => TransferStatus::Failed,
                };
                Ok(TransferTaskStatus {
                    task_id: row.get(0)?,
                    status,
                })
            },
        )?;

        for persisted_task in persisted {
            if let Some(existing) = results
                .iter_mut()
                .find(|task| task.task_id == persisted_task.task_id)
            {
                existing.status = persisted_task.status;
            } else {
                results.push(persisted_task);
            }
        }

        Ok(results)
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
        fs::create_dir_all(&local_target_dir).await?;

        for remote_path in remote_paths {
            download_entry_tree(
                remote_fs.clone(),
                remote_path,
                &local_target_dir,
                task_id_prefix,
            )
            .await?;
        }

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

        for local_path in local_paths {
            let local_path = PathBuf::from(local_path);
            upload_entry_tree(remote_fs.clone(), &local_path, remote_target_dir).await?;
        }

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

async fn upload_entry_tree(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    local_path: &Path,
    remote_target_dir: &str,
) -> Result<()> {
    let mut stack = vec![(local_path.to_path_buf(), remote_target_dir.to_string())];

    while let Some((current_local_path, current_remote_dir)) = stack.pop() {
        let metadata = match fs::symlink_metadata(&current_local_path).await {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };

        if metadata.file_type().is_symlink() {
            continue;
        }

        let file_name = match current_local_path
            .file_name()
            .and_then(|name| name.to_str())
        {
            Some(name) if !name.trim().is_empty() => name,
            _ => continue,
        };

        let remote_target_path = join_remote_path(&current_remote_dir, file_name);

        if metadata.is_dir() {
            ensure_remote_dir(remote_fs.clone(), &remote_target_path).await?;
            let mut read_dir = fs::read_dir(&current_local_path).await?;
            let mut children = Vec::new();
            while let Some(entry) = read_dir.next_entry().await? {
                children.push(entry.path());
            }
            children.sort();
            for child_path in children.into_iter().rev() {
                stack.push((child_path, remote_target_path.clone()));
            }
            continue;
        }

        if metadata.is_file() {
            remote_fs
                .upload(
                    &current_local_path.to_string_lossy(),
                    &remote_target_path,
                    None,
                )
                .await?;
        }
    }

    Ok(())
}

async fn download_entry_tree(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    remote_path: &str,
    local_target_dir: &Path,
    task_id_prefix: Option<&str>,
) -> Result<()> {
    let info = remote_fs.stat(remote_path).await?;
    let root_name = get_remote_name(remote_path);
    let root_local_path = local_target_dir.join(root_name);

    if info.is_dir {
        fs::create_dir_all(&root_local_path).await?;
        let mut stack = vec![(remote_path.to_string(), root_local_path)];
        while let Some((current_remote, current_local)) = stack.pop() {
            fs::create_dir_all(&current_local).await?;
            let children = remote_fs.list_dir(&current_remote).await?;
            for child in children {
                let child_local = current_local.join(&child.name);
                if child.is_dir {
                    stack.push((child.path, child_local));
                } else {
                    let task_id = task_id_prefix
                        .map(|prefix| format!("{prefix}:{}", child.path))
                        .unwrap_or_else(|| format!("download:{}", child.path));
                    remote_fs
                        .download(
                            &child.path,
                            child_local.to_string_lossy().as_ref(),
                            Some(task_id.as_str()),
                        )
                        .await?;
                }
            }
        }
    } else {
        let task_id = task_id_prefix
            .map(|prefix| format!("{prefix}:{}", info.path))
            .unwrap_or_else(|| format!("download:{}", info.path));
        remote_fs
            .download(
                &info.path,
                root_local_path.to_string_lossy().as_ref(),
                Some(task_id.as_str()),
            )
            .await?;
    }

    Ok(())
}

fn get_remote_name(path: &str) -> String {
    path.rsplit('/')
        .find(|segment| !segment.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| "root".to_string())
}

async fn ensure_remote_dir(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    remote_path: &str,
) -> Result<()> {
    match remote_fs.create_dir(remote_path).await {
        Ok(()) => Ok(()),
        Err(error) => {
            let stat = remote_fs.stat(remote_path).await;
            match stat {
                Ok(info) if info.is_dir => Ok(()),
                _ => Err(error),
            }
        }
    }
}

fn join_remote_path(base: &str, name: &str) -> String {
    if base == "/" {
        format!("/{name}")
    } else {
        format!("{}/{}", base.trim_end_matches('/'), name)
    }
}

async fn delete_remote_entry_tree(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    remote_path: &str,
    is_dir: bool,
) -> Result<()> {
    if !is_dir {
        return remote_fs.delete(remote_path, false).await;
    }

    // Delete directories in post-order so non-empty folders are removed safely.
    let mut stack = vec![(remote_path.to_string(), false)];

    while let Some((current_path, children_loaded)) = stack.pop() {
        if children_loaded {
            remote_fs.delete(&current_path, true).await?;
            continue;
        }

        stack.push((current_path.clone(), true));
        let children = remote_fs.list_dir(&current_path).await?;
        for child in children.into_iter().rev() {
            if child.is_dir {
                stack.push((child.path, false));
            } else {
                remote_fs.delete(&child.path, false).await?;
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;
    use std::sync::{Arc, Mutex};

    use async_trait::async_trait;

    use super::delete_remote_entry_tree;
    use crate::core::runtime_session::RemoteFileSystemPort;
    use crate::errors::{AppError, Result};
    use crate::protocols::shared::sftp::{SftpFileInfo, TransferTaskStatus};

    #[derive(Clone)]
    struct MockRemoteFs {
        tree: Arc<HashMap<String, Vec<SftpFileInfo>>>,
        deleted: Arc<Mutex<Vec<(String, bool)>>>,
    }

    impl MockRemoteFs {
        fn new(tree: HashMap<String, Vec<SftpFileInfo>>) -> Self {
            Self {
                tree: Arc::new(tree),
                deleted: Arc::new(Mutex::new(Vec::new())),
            }
        }
    }

    #[async_trait]
    impl RemoteFileSystemPort for MockRemoteFs {
        async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
            self.tree
                .get(path)
                .cloned()
                .ok_or_else(|| AppError::Other(format!("Missing mock directory: {path}")))
        }

        async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
            Err(AppError::Other(format!("Unexpected stat call for {path}")))
        }

        async fn create_dir(&self, path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected create_dir call for {path}"
            )))
        }

        async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
            self.deleted
                .lock()
                .expect("mock delete log should lock")
                .push((path.to_string(), is_dir));
            Ok(())
        }

        async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected rename call for {old_path} -> {new_path}"
            )))
        }

        async fn upload(
            &self,
            local_path: &str,
            remote_path: &str,
            task_id: Option<&str>,
        ) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected upload call for {local_path} -> {remote_path} ({task_id:?})"
            )))
        }

        async fn download(
            &self,
            remote_path: &str,
            local_path: &str,
            task_id: Option<&str>,
        ) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected download call for {remote_path} -> {local_path} ({task_id:?})"
            )))
        }

        fn list_transfer_tasks(&self) -> Result<Vec<TransferTaskStatus>> {
            Ok(Vec::new())
        }

        fn clear_finished_transfers(&self) -> Result<usize> {
            Ok(0)
        }
    }

    fn mock_file(path: &str) -> SftpFileInfo {
        SftpFileInfo {
            name: path.rsplit('/').next().unwrap_or(path).to_string(),
            path: path.to_string(),
            size: 1,
            is_dir: false,
            permissions: 0,
            modified: 0,
        }
    }

    fn mock_dir(path: &str) -> SftpFileInfo {
        SftpFileInfo {
            name: path.rsplit('/').next().unwrap_or(path).to_string(),
            path: path.to_string(),
            size: 0,
            is_dir: true,
            permissions: 0,
            modified: 0,
        }
    }

    #[tokio::test]
    async fn delete_nested_remote_directory_recursively() {
        let mock = MockRemoteFs::new(HashMap::from([
            (
                "/var".to_string(),
                vec![mock_dir("/var/log"), mock_file("/var/readme.txt")],
            ),
            (
                "/var/log".to_string(),
                vec![mock_file("/var/log/app.log"), mock_dir("/var/log/archive")],
            ),
            (
                "/var/log/archive".to_string(),
                vec![mock_file("/var/log/archive/old.log")],
            ),
        ]));
        let deleted = mock.deleted.clone();
        let remote_fs: Arc<dyn RemoteFileSystemPort> = Arc::new(mock);

        delete_remote_entry_tree(remote_fs, "/var", true)
            .await
            .expect("recursive delete should succeed");

        assert_eq!(
            deleted.lock().expect("mock delete log should lock").clone(),
            vec![
                ("/var/readme.txt".to_string(), false),
                ("/var/log/app.log".to_string(), false),
                ("/var/log/archive/old.log".to_string(), false),
                ("/var/log/archive".to_string(), true),
                ("/var/log".to_string(), true),
                ("/var".to_string(), true),
            ]
        );
    }
}
