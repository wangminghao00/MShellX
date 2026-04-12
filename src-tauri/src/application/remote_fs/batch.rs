use std::path::{Path, PathBuf};
use std::sync::Arc;

use tokio::fs;
use tokio::sync::Semaphore;
use tokio::task::JoinSet;

use crate::core::runtime_session::RemoteFileSystemPort;
use crate::errors::{AppError, Result};
use crate::protocols::shared::sftp::SftpFileInfo;

use super::errors::transfer_error;
use super::path::{get_remote_name, sanitize_local_entry_name};

type RemoteFsPort = Arc<dyn RemoteFileSystemPort>;
const BATCH_TRANSFER_CONCURRENCY: usize = 4;

pub(super) async fn collect_upload_tasks(
    remote_fs: RemoteFsPort,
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

pub(super) async fn collect_download_tasks(
    remote_fs: RemoteFsPort,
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
            collect_download_dir_tasks(
                remote_fs.clone(),
                remote_path,
                &root_local_path,
                task_id_prefix,
                &mut downloads,
            )
            .await?;
        } else {
            let task_id = task_id_prefix
                .map(|prefix| format!("{prefix}:{}", info.path))
                .unwrap_or_else(|| format!("download:{}", info.path));
            downloads.push((info.path, root_local_path, task_id));
        }
    }

    Ok(downloads)
}

async fn collect_download_dir_tasks(
    remote_fs: RemoteFsPort,
    root_remote_path: &str,
    root_local_path: &Path,
    task_id_prefix: Option<&str>,
    downloads: &mut Vec<(String, PathBuf, String)>,
) -> Result<()> {
    let mut stack = vec![(root_remote_path.to_string(), root_local_path.to_path_buf())];
    while let Some((current_remote, current_local)) = stack.pop() {
        fs::create_dir_all(&current_local)
            .await
            .map_err(|error| transfer_error("Prepare nested download directory failed", error))?;
        let children = remote_fs.list_dir(&current_remote).await?;
        for child in children {
            let child_local = current_local.join(sanitize_local_entry_name(&child.name));
            push_download_child(task_id_prefix, downloads, &mut stack, child, child_local);
        }
    }
    Ok(())
}

fn push_download_child(
    task_id_prefix: Option<&str>,
    downloads: &mut Vec<(String, PathBuf, String)>,
    stack: &mut Vec<(String, PathBuf)>,
    child: SftpFileInfo,
    child_local: PathBuf,
) {
    if child.is_dir {
        stack.push((child.path, child_local));
        return;
    }
    let task_id = task_id_prefix
        .map(|prefix| format!("{prefix}:{}", child.path))
        .unwrap_or_else(|| format!("download:{}", child.path));
    downloads.push((child.path, child_local, task_id));
}

pub(super) async fn run_upload_tasks(
    remote_fs: RemoteFsPort,
    uploads: Vec<(PathBuf, String)>,
) -> Result<()> {
    let mut tasks = JoinSet::new();
    let limiter = Arc::new(Semaphore::new(BATCH_TRANSFER_CONCURRENCY));

    for (local_path, remote_path) in uploads {
        let permit = limiter
            .clone()
            .acquire_owned()
            .await
            .map_err(|error| transfer_error("Acquire batch upload permit failed", error))?;
        let remote_fs = remote_fs.clone();
        let local_path_string = local_path.to_string_lossy().to_string();
        tasks.spawn(async move {
            let _permit = permit;
            remote_fs
                .upload(&local_path_string, &remote_path, None)
                .await
        });
    }

    join_all_transfer_tasks(&mut tasks, "Join batch upload task failed").await
}

pub(super) async fn run_download_tasks(
    remote_fs: RemoteFsPort,
    downloads: Vec<(String, PathBuf, String)>,
) -> Result<()> {
    let mut tasks = JoinSet::new();
    let limiter = Arc::new(Semaphore::new(BATCH_TRANSFER_CONCURRENCY));

    for (remote_path, local_path, task_id) in downloads {
        let permit = limiter
            .clone()
            .acquire_owned()
            .await
            .map_err(|error| transfer_error("Acquire batch download permit failed", error))?;
        let remote_fs = remote_fs.clone();
        let local_path_string = local_path.to_string_lossy().to_string();
        tasks.spawn(async move {
            let _permit = permit;
            remote_fs
                .download(&remote_path, &local_path_string, Some(task_id.as_str()))
                .await
        });
    }

    join_all_transfer_tasks(&mut tasks, "Join batch download task failed").await
}

async fn join_all_transfer_tasks(tasks: &mut JoinSet<Result<()>>, context: &str) -> Result<()> {
    let mut first_error: Option<AppError> = None;
    while let Some(result) = tasks.join_next().await {
        match result {
            Ok(Ok(())) => {}
            Ok(Err(error)) => {
                if first_error.is_none() {
                    first_error = Some(error);
                }
            }
            Err(error) => {
                if first_error.is_none() {
                    first_error = Some(transfer_error(context, error));
                }
            }
        }
    }

    if let Some(error) = first_error {
        return Err(error);
    }
    Ok(())
}

pub(super) async fn ensure_remote_dir(remote_fs: RemoteFsPort, remote_path: &str) -> Result<()> {
    match remote_fs.create_dir(remote_path).await {
        Ok(()) => Ok(()),
        Err(error) => match remote_fs.stat(remote_path).await {
            Ok(info) if info.is_dir => Ok(()),
            _ => Err(error),
        },
    }
}

fn join_remote_path(base: &str, name: &str) -> String {
    if base == "/" {
        format!("/{name}")
    } else {
        format!("{}/{}", base.trim_end_matches('/'), name)
    }
}
