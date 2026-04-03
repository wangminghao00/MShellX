use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::errors::{AppError, Result};
use crate::protocols::shared::sftp::{
    SftpFileInfo, SftpTextFile, TransferStatus, TransferTaskStatus,
};
use std::path::{Path, PathBuf};
use tokio::fs;
use tokio::task::JoinSet;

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

async fn collect_upload_tasks(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    local_paths: &[String],
    remote_target_dir: &str,
) -> Result<Vec<(PathBuf, String)>> {
    let mut stack = local_paths
        .iter()
        .map(|path| (PathBuf::from(path), remote_target_dir.to_string()))
        .collect::<Vec<_>>();
    let mut uploads = Vec::new();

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
            let mut read_dir = fs::read_dir(&current_local_path)
                .await
                .map_err(|error| transfer_error("Read local upload directory failed", error))?;
            let mut children = Vec::new();
            while let Some(entry) = read_dir
                .next_entry()
                .await
                .map_err(|error| transfer_error("Enumerate local upload directory failed", error))?
            {
                children.push(entry.path());
            }
            children.sort();
            for child_path in children.into_iter().rev() {
                stack.push((child_path, remote_target_path.clone()));
            }
            continue;
        }

        if metadata.is_file() {
            uploads.push((current_local_path, remote_target_path));
        }
    }

    Ok(uploads)
}

async fn collect_download_tasks(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    remote_paths: &[String],
    local_target_dir: &Path,
    task_id_prefix: Option<&str>,
) -> Result<Vec<(String, PathBuf, String)>> {
    let mut downloads = Vec::new();

    for remote_path in remote_paths {
        let info = remote_fs.stat(remote_path).await?;
        let root_name = sanitize_local_entry_name(&get_remote_name(remote_path));
        let root_local_path = local_target_dir.join(root_name);

        if info.is_dir {
            fs::create_dir_all(&root_local_path)
                .await
                .map_err(|error| {
                    transfer_error("Prepare download target directory failed", error)
                })?;
            let mut stack = vec![(remote_path.to_string(), root_local_path)];
            while let Some((current_remote, current_local)) = stack.pop() {
                fs::create_dir_all(&current_local).await.map_err(|error| {
                    transfer_error("Prepare nested download directory failed", error)
                })?;
                let children = remote_fs.list_dir(&current_remote).await?;
                for child in children {
                    let child_local = current_local.join(sanitize_local_entry_name(&child.name));
                    if child.is_dir {
                        stack.push((child.path, child_local));
                    } else {
                        let task_id = task_id_prefix
                            .map(|prefix| format!("{prefix}:{}", child.path))
                            .unwrap_or_else(|| format!("download:{}", child.path));
                        downloads.push((child.path, child_local, task_id));
                    }
                }
            }
        } else {
            let task_id = task_id_prefix
                .map(|prefix| format!("{prefix}:{}", info.path))
                .unwrap_or_else(|| format!("download:{}", info.path));
            downloads.push((info.path, root_local_path, task_id));
        }
    }

    Ok(downloads)
}

async fn run_upload_tasks(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    uploads: Vec<(PathBuf, String)>,
) -> Result<()> {
    let mut tasks = JoinSet::new();

    for (local_path, remote_path) in uploads {
        let remote_fs = remote_fs.clone();
        let local_path_string = local_path.to_string_lossy().to_string();
        tasks.spawn(async move {
            remote_fs
                .upload(&local_path_string, &remote_path, None)
                .await
        });
    }

    while let Some(result) = tasks.join_next().await {
        let task_result =
            result.map_err(|error| transfer_error("Join batch upload task failed", error))?;
        task_result?;
    }

    Ok(())
}

async fn run_download_tasks(
    remote_fs: std::sync::Arc<dyn crate::core::runtime_session::RemoteFileSystemPort>,
    downloads: Vec<(String, PathBuf, String)>,
) -> Result<()> {
    let mut tasks = JoinSet::new();

    for (remote_path, local_path, task_id) in downloads {
        let remote_fs = remote_fs.clone();
        let local_path_string = local_path.to_string_lossy().to_string();
        tasks.spawn(async move {
            remote_fs
                .download(&remote_path, &local_path_string, Some(task_id.as_str()))
                .await
        });
    }

    while let Some(result) = tasks.join_next().await {
        let task_result =
            result.map_err(|error| transfer_error("Join batch download task failed", error))?;
        task_result?;
    }

    Ok(())
}

fn get_remote_name(path: &str) -> String {
    path.rsplit('/')
        .find(|segment| !segment.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| "root".to_string())
}

fn ensure_absolute_local_path(path: &Path, field: &str) -> Result<()> {
    if path.is_absolute() {
        return Ok(());
    }
    Err(AppError::InvalidArgumentAbsolutePath(field))
}

fn sanitize_download_target_path(path: &Path) -> PathBuf {
    let Some(file_name) = path.file_name().and_then(|value| value.to_str()) else {
        return path.to_path_buf();
    };

    let sanitized_file_name = sanitize_local_entry_name(file_name);
    if sanitized_file_name == file_name {
        return path.to_path_buf();
    }

    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(sanitized_file_name),
        _ => PathBuf::from(sanitized_file_name),
    }
}

fn sanitize_local_entry_name(name: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        sanitize_windows_entry_name(name)
    }

    #[cfg(not(target_os = "windows"))]
    {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            "download".to_string()
        } else {
            trimmed.to_string()
        }
    }
}

#[cfg(target_os = "windows")]
fn sanitize_windows_entry_name(name: &str) -> String {
    let invalid = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    let mut sanitized = name
        .chars()
        .map(|ch| {
            if ch.is_control() || invalid.contains(&ch) {
                '_'
            } else {
                ch
            }
        })
        .collect::<String>();

    sanitized = sanitized.trim_end_matches(['.', ' ']).to_string();
    if sanitized.is_empty() || sanitized == "." || sanitized == ".." {
        return "download".to_string();
    }

    let stem = sanitized.split('.').next().unwrap_or_default();
    if is_windows_reserved_name(stem) {
        if let Some((prefix, suffix)) = sanitized.split_once('.') {
            sanitized = format!("{prefix}_.{suffix}");
        } else {
            sanitized.push('_');
        }
    }

    sanitized
}

#[cfg(target_os = "windows")]
fn is_windows_reserved_name(name: &str) -> bool {
    let normalized = name.trim().to_ascii_uppercase();
    matches!(
        normalized.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn transfer_error(context: &str, error: impl std::fmt::Display) -> AppError {
    AppError::Transfer(format!("{context} - {error}"))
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
    use std::path::Path;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use async_trait::async_trait;
    use tokio::time::{sleep, Duration};

    use super::{
        delete_remote_entry_tree, sanitize_download_target_path, RemoteFileSystemApplicationService,
    };
    use crate::api::response::{ApiErrorCode, ApiLocale};
    use crate::core::runtime_session::{
        RemoteFileSystemPort, RuntimeSessionCapability, RuntimeSessionControlPort,
        RuntimeSessionDescriptor, RuntimeSessionRegistration, RuntimeSessionRegistry,
        RuntimeSessionType,
    };
    use crate::errors::{AppError, Result};
    use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile, TransferTaskStatus};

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

        async fn create_file(&self, path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected create_file call for {path}"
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

        async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
            Err(AppError::Other(format!(
                "Unexpected read_file call for {path}"
            )))
        }

        async fn write_file(&self, path: &str, content: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected write_file call for {path} ({content})"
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

    #[derive(Clone, Default)]
    struct RecordingRemoteFs {
        created_files: Arc<Mutex<Vec<String>>>,
        read_files: Arc<HashMap<String, SftpTextFile>>,
        written_files: Arc<Mutex<Vec<(String, String)>>>,
    }

    #[async_trait]
    impl RemoteFileSystemPort for RecordingRemoteFs {
        async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
            Err(AppError::Other(format!(
                "Unexpected list_dir call for {path}"
            )))
        }

        async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
            Err(AppError::Other(format!("Unexpected stat call for {path}")))
        }

        async fn create_dir(&self, path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected create_dir call for {path}"
            )))
        }

        async fn create_file(&self, path: &str) -> Result<()> {
            self.created_files
                .lock()
                .expect("create file log should lock")
                .push(path.to_string());
            Ok(())
        }

        async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected delete call for {path} ({is_dir})"
            )))
        }

        async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected rename call for {old_path} -> {new_path}"
            )))
        }

        async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
            self.read_files
                .get(path)
                .cloned()
                .ok_or_else(|| AppError::Other(format!("Missing mock file content: {path}")))
        }

        async fn write_file(&self, path: &str, content: &str) -> Result<()> {
            self.written_files
                .lock()
                .expect("write file log should lock")
                .push((path.to_string(), content.to_string()));
            Ok(())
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

    #[derive(Clone)]
    struct ConcurrentTransferRemoteFs {
        tree: Arc<HashMap<String, Vec<SftpFileInfo>>>,
        uploads: Arc<Mutex<Vec<(String, String)>>>,
        downloads: Arc<Mutex<Vec<(String, String)>>>,
        active_uploads: Arc<AtomicUsize>,
        active_downloads: Arc<AtomicUsize>,
        max_uploads: Arc<AtomicUsize>,
        max_downloads: Arc<AtomicUsize>,
    }

    impl ConcurrentTransferRemoteFs {
        fn new(tree: HashMap<String, Vec<SftpFileInfo>>) -> Self {
            Self {
                tree: Arc::new(tree),
                uploads: Arc::new(Mutex::new(Vec::new())),
                downloads: Arc::new(Mutex::new(Vec::new())),
                active_uploads: Arc::new(AtomicUsize::new(0)),
                active_downloads: Arc::new(AtomicUsize::new(0)),
                max_uploads: Arc::new(AtomicUsize::new(0)),
                max_downloads: Arc::new(AtomicUsize::new(0)),
            }
        }
    }

    fn update_max(target: &AtomicUsize, candidate: usize) {
        let mut current = target.load(Ordering::SeqCst);
        while candidate > current {
            match target.compare_exchange(current, candidate, Ordering::SeqCst, Ordering::SeqCst) {
                Ok(_) => return,
                Err(next) => current = next,
            }
        }
    }

    #[async_trait]
    impl RemoteFileSystemPort for ConcurrentTransferRemoteFs {
        async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
            self.tree
                .get(path)
                .cloned()
                .ok_or_else(|| AppError::Other(format!("Missing mock directory: {path}")))
        }

        async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
            if let Some((_, children)) = self
                .tree
                .iter()
                .find(|(_, children)| children.iter().any(|child| child.path == path))
            {
                if let Some(child) = children.iter().find(|child| child.path == path) {
                    return Ok(child.clone());
                }
            }

            self.tree
                .get(path)
                .map(|_| mock_dir(path))
                .ok_or_else(|| AppError::Other(format!("Missing stat entry: {path}")))
        }

        async fn create_dir(&self, _path: &str) -> Result<()> {
            Ok(())
        }

        async fn create_file(&self, path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected create_file call for {path}"
            )))
        }

        async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected delete call for {path} ({is_dir})"
            )))
        }

        async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected rename call for {old_path} -> {new_path}"
            )))
        }

        async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
            Err(AppError::Other(format!(
                "Unexpected read_file call for {path}"
            )))
        }

        async fn write_file(&self, path: &str, content: &str) -> Result<()> {
            Err(AppError::Other(format!(
                "Unexpected write_file call for {path} ({content})"
            )))
        }

        async fn upload(
            &self,
            local_path: &str,
            remote_path: &str,
            _task_id: Option<&str>,
        ) -> Result<()> {
            let active = self.active_uploads.fetch_add(1, Ordering::SeqCst) + 1;
            update_max(&self.max_uploads, active);
            sleep(Duration::from_millis(40)).await;
            self.uploads
                .lock()
                .expect("upload log should lock")
                .push((local_path.to_string(), remote_path.to_string()));
            self.active_uploads.fetch_sub(1, Ordering::SeqCst);
            Ok(())
        }

        async fn download(
            &self,
            remote_path: &str,
            local_path: &str,
            _task_id: Option<&str>,
        ) -> Result<()> {
            let active = self.active_downloads.fetch_add(1, Ordering::SeqCst) + 1;
            update_max(&self.max_downloads, active);
            sleep(Duration::from_millis(40)).await;
            self.downloads
                .lock()
                .expect("download log should lock")
                .push((remote_path.to_string(), local_path.to_string()));
            self.active_downloads.fetch_sub(1, Ordering::SeqCst);
            Ok(())
        }

        fn list_transfer_tasks(&self) -> Result<Vec<TransferTaskStatus>> {
            Ok(Vec::new())
        }

        fn clear_finished_transfers(&self) -> Result<usize> {
            Ok(0)
        }
    }

    #[derive(Clone, Default)]
    struct NoopControlPort;

    #[async_trait]
    impl RuntimeSessionControlPort for NoopControlPort {
        async fn close(&self) -> Result<()> {
            Ok(())
        }

        async fn reconnect(&self) -> Result<()> {
            Ok(())
        }
    }

    fn build_service(
        remote_fs: Arc<dyn RemoteFileSystemPort>,
    ) -> RemoteFileSystemApplicationService {
        let registry = RuntimeSessionRegistry::new();
        registry
            .register(RuntimeSessionRegistration {
                descriptor: RuntimeSessionDescriptor {
                    session_id: "session-1".to_string(),
                    session_type: RuntimeSessionType::Ssh,
                    capabilities: vec![RuntimeSessionCapability::RemoteFs],
                    connection_id: None,
                    host: Some("127.0.0.1".to_string()),
                    port: Some(22),
                    display_name: "mock".to_string(),
                },
                control: Arc::new(NoopControlPort),
                terminal: None,
                remote_exec: None,
                remote_fs: Some(remote_fs),
                port_forward: None,
            })
            .expect("runtime session should register");
        RemoteFileSystemApplicationService::new(registry)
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

    #[tokio::test]
    async fn file_api_methods_delegate_to_remote_fs_port() {
        let mock = RecordingRemoteFs {
            read_files: Arc::new(HashMap::from([(
                "/tmp/demo.txt".to_string(),
                SftpTextFile {
                    content: "demo".to_string(),
                    size: 4,
                },
            )])),
            ..RecordingRemoteFs::default()
        };
        let created = mock.created_files.clone();
        let written = mock.written_files.clone();
        let service = build_service(Arc::new(mock));

        service
            .create_file("session-1", "/tmp/demo.txt")
            .await
            .expect("create file should delegate");
        let payload = service
            .read_file("session-1", "/tmp/demo.txt")
            .await
            .expect("read file should delegate");
        service
            .write_file("session-1", "/tmp/demo.txt", "updated")
            .await
            .expect("write file should delegate");

        assert_eq!(
            created.lock().expect("create log should lock").clone(),
            vec!["/tmp/demo.txt".to_string()]
        );
        assert_eq!(payload.content, "demo");
        assert_eq!(payload.size, 4);
        assert_eq!(
            written.lock().expect("write log should lock").clone(),
            vec![("/tmp/demo.txt".to_string(), "updated".to_string())]
        );
    }

    #[tokio::test]
    async fn single_download_rejects_relative_local_path() {
        let service = build_service(Arc::new(RecordingRemoteFs::default()));

        let error = service
            .download("session-1", "/tmp/demo.txt", "downloads/demo.txt", None)
            .await
            .expect_err("relative local download path should be rejected");

        assert_eq!(error.code(), ApiErrorCode::InvalidArgument);
        assert_eq!(
            error.localized_message(ApiLocale::EnUs),
            "Parameter `local_path` must be an absolute path"
        );
    }

    #[tokio::test]
    async fn batch_download_rejects_relative_target_directory() {
        let service = build_service(Arc::new(RecordingRemoteFs::default()));

        let error = service
            .download_entries(
                "session-1",
                &["/tmp/demo.txt".to_string()],
                "downloads",
                Some("batch"),
            )
            .await
            .expect_err("relative batch download directory should be rejected");

        assert_eq!(error.code(), ApiErrorCode::InvalidArgument);
        assert_eq!(
            error.localized_message(ApiLocale::EnUs),
            "Parameter `local_target_dir` must be an absolute path"
        );
    }

    #[test]
    fn download_leaf_name_is_sanitized_for_host_filesystem() {
        let local_path = sanitize_download_target_path(Path::new(
            r"C:\Users\Administrator\Downloads\report:demo?.txt",
        ));

        #[cfg(target_os = "windows")]
        assert_eq!(
            local_path.to_string_lossy(),
            r"C:\Users\Administrator\Downloads\report_demo_.txt"
        );

        #[cfg(not(target_os = "windows"))]
        assert_eq!(
            local_path.to_string_lossy(),
            r"C:\Users\Administrator\Downloads\report:demo?.txt"
        );
    }

    #[test]
    fn windows_reserved_device_name_is_sanitized() {
        let local_path =
            sanitize_download_target_path(Path::new(r"C:\Users\Administrator\Downloads\CON.txt"));

        #[cfg(target_os = "windows")]
        assert_eq!(
            local_path.to_string_lossy(),
            r"C:\Users\Administrator\Downloads\CON_.txt"
        );

        #[cfg(not(target_os = "windows"))]
        assert_eq!(
            local_path.to_string_lossy(),
            r"C:\Users\Administrator\Downloads\CON.txt"
        );
    }

    #[tokio::test]
    async fn download_entries_dispatches_multiple_downloads_concurrently() {
        let mock = ConcurrentTransferRemoteFs::new(HashMap::from([(
            "/batch".to_string(),
            vec![mock_file("/batch/a.txt"), mock_file("/batch/b.txt")],
        )]));
        let downloads = mock.downloads.clone();
        let max_downloads = mock.max_downloads.clone();
        let service = build_service(Arc::new(mock));

        let target_dir = std::env::temp_dir().join(format!(
            "mshellx-download-test-{}",
            crate::utils::generate_id()
        ));
        service
            .download_entries(
                "session-1",
                &["/batch".to_string()],
                target_dir.to_string_lossy().as_ref(),
                Some("batch"),
            )
            .await
            .expect("batch download should succeed");

        assert_eq!(downloads.lock().expect("download log should lock").len(), 2);
        assert!(
            max_downloads.load(Ordering::SeqCst) >= 2,
            "expected concurrent downloads, observed max concurrency {}",
            max_downloads.load(Ordering::SeqCst)
        );
        let _ = std::fs::remove_dir_all(&target_dir);
    }

    #[tokio::test]
    async fn upload_entries_dispatches_multiple_uploads_concurrently() {
        let mock = ConcurrentTransferRemoteFs::new(HashMap::new());
        let uploads = mock.uploads.clone();
        let max_uploads = mock.max_uploads.clone();
        let service = build_service(Arc::new(mock));

        let root_dir = std::env::temp_dir().join(format!(
            "mshellx-upload-test-{}",
            crate::utils::generate_id()
        ));
        std::fs::create_dir_all(&root_dir).expect("temp upload root should exist");
        let folder = root_dir.join("payload");
        std::fs::create_dir_all(&folder).expect("temp upload folder should exist");
        std::fs::write(folder.join("a.txt"), b"a").expect("first temp file should write");
        std::fs::write(folder.join("b.txt"), b"b").expect("second temp file should write");

        service
            .upload_entries(
                "session-1",
                &[folder.to_string_lossy().to_string()],
                "/remote",
            )
            .await
            .expect("batch upload should succeed");

        assert_eq!(uploads.lock().expect("upload log should lock").len(), 2);
        assert!(
            max_uploads.load(Ordering::SeqCst) >= 2,
            "expected concurrent uploads, observed max concurrency {}",
            max_uploads.load(Ordering::SeqCst)
        );
        let _ = std::fs::remove_dir_all(&root_dir);
    }
}
