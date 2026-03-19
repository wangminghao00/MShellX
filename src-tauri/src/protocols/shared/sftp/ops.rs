use std::cmp::Ordering;
use std::sync::Arc;

use russh_sftp::client::SftpSession;

use crate::errors::{AppError, Result};

use super::provider::SftpProvider;
use super::retry::with_sftp_retry;
use super::types::SftpFileInfo;

pub(super) async fn list_dir<P>(
    provider: &P,
    session_id: &str,
    path: &str,
) -> Result<Vec<SftpFileInfo>>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            let mut files = sftp
                .read_dir(path.clone())
                .await
                .map_err(|error| AppError::Ssh(format!("List remote directory failed - {error}")))?
                .map(|entry| {
                    let metadata = entry.metadata();
                    let name = entry.file_name();
                    SftpFileInfo {
                        name: name.clone(),
                        path: join_remote_path(&path, &name),
                        size: metadata.size.unwrap_or(0),
                        is_dir: metadata.is_dir(),
                        permissions: metadata.permissions.unwrap_or(0),
                        modified: metadata.mtime.unwrap_or(0).into(),
                    }
                })
                .collect::<Vec<_>>();

            files.sort_by(|left, right| match (left.is_dir, right.is_dir) {
                (true, false) => Ordering::Less,
                (false, true) => Ordering::Greater,
                _ => left.name.to_lowercase().cmp(&right.name.to_lowercase()),
            });

            Ok(files)
        }
    })
    .await
}

pub(super) async fn stat<P>(provider: &P, session_id: &str, path: &str) -> Result<SftpFileInfo>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            let metadata = sftp
                .metadata(path.clone())
                .await
                .map_err(|error| AppError::Ssh(format!("Stat remote path failed - {error}")))?;

            Ok(SftpFileInfo {
                name: file_name_from_path(&path),
                path: path.clone(),
                size: metadata.size.unwrap_or(0),
                is_dir: metadata.is_dir(),
                permissions: metadata.permissions.unwrap_or(0),
                modified: metadata.mtime.unwrap_or(0).into(),
            })
        }
    })
    .await
}

pub(super) async fn create_dir<P>(provider: &P, session_id: &str, path: &str) -> Result<()>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            sftp.create_dir(path.clone())
                .await
                .map_err(|error| AppError::Ssh(format!("Create remote directory failed - {error}")))
        }
    })
    .await
}

pub(super) async fn delete<P>(
    provider: &P,
    session_id: &str,
    path: &str,
    is_dir: bool,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            if is_dir {
                sftp.remove_dir(path.clone()).await.map_err(|error| {
                    AppError::Ssh(format!("Delete remote directory failed - {error}"))
                })
            } else {
                sftp.remove_file(path.clone())
                    .await
                    .map_err(|error| AppError::Ssh(format!("Delete remote file failed - {error}")))
            }
        }
    })
    .await
}

pub(super) async fn rename<P>(
    provider: &P,
    session_id: &str,
    old_path: &str,
    new_path: &str,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    let old_path = old_path.to_string();
    let new_path = new_path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let old_path = old_path.clone();
        let new_path = new_path.clone();
        async move {
            sftp.rename(old_path.clone(), new_path.clone())
                .await
                .map_err(|error| AppError::Ssh(format!("Rename remote path failed - {error}")))
        }
    })
    .await
}

fn join_remote_path(base: &str, name: &str) -> String {
    if base == "/" {
        format!("/{name}")
    } else {
        format!("{}/{}", base.trim_end_matches('/'), name)
    }
}

fn file_name_from_path(path: &str) -> String {
    path.rsplit('/')
        .find(|segment| !segment.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| "/".to_string())
}
