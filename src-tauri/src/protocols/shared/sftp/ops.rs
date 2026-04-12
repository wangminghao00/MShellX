use std::cmp::Ordering;
use std::sync::Arc;

use russh_sftp::client::SftpSession;
use russh_sftp::protocol::OpenFlags;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};

use super::provider::SftpProvider;
use super::retry::with_sftp_retry;
use super::types::{SftpFileInfo, SftpTextFile};

const MAX_TEXT_FILE_SIZE_BYTES: u64 = 512 * 1024;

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
                        uid: metadata.uid,
                        gid: metadata.gid,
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
                uid: metadata.uid,
                gid: metadata.gid,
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

pub(super) async fn create_file<P>(provider: &P, session_id: &str, path: &str) -> Result<()>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            let mut file = sftp
                .open_with_flags(path.clone(), OpenFlags::CREATE | OpenFlags::WRITE)
                .await
                .map_err(|error| AppError::Ssh(format!("Create remote file failed - {error}")))?;
            file.shutdown()
                .await
                .map_err(|error| AppError::Ssh(format!("Finalize remote file failed - {error}")))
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

pub(super) async fn read_file<P>(provider: &P, session_id: &str, path: &str) -> Result<SftpTextFile>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        async move {
            let metadata = sftp.metadata(path.clone()).await.map_err(|error| {
                AppError::Ssh(format!("Read remote file metadata failed - {error}"))
            })?;
            if metadata.is_dir() {
                return Err(AppError::Ssh("Remote path is a directory".to_string()));
            }

            let size = metadata.size.unwrap_or(0);
            if size > MAX_TEXT_FILE_SIZE_BYTES {
                return Err(AppError::Ssh(format!(
                    "Remote file exceeds editable size limit ({MAX_TEXT_FILE_SIZE_BYTES} bytes)"
                )));
            }

            let mut file = sftp
                .open(path.clone())
                .await
                .map_err(|error| AppError::Ssh(format!("Open remote file failed - {error}")))?;
            let mut bytes = Vec::with_capacity(size as usize);
            file.read_to_end(&mut bytes)
                .await
                .map_err(|error| AppError::Ssh(format!("Read remote file failed - {error}")))?;

            if bytes.len() as u64 > MAX_TEXT_FILE_SIZE_BYTES {
                return Err(AppError::Ssh(format!(
                    "Remote file exceeds editable size limit ({MAX_TEXT_FILE_SIZE_BYTES} bytes)"
                )));
            }

            let content = String::from_utf8(bytes)
                .map_err(|_| AppError::Ssh("Remote file is not valid UTF-8 text".to_string()))?;

            Ok(SftpTextFile {
                size: content.len() as u64,
                content,
            })
        }
    })
    .await
}

pub(super) async fn write_file<P>(
    provider: &P,
    session_id: &str,
    path: &str,
    content: &str,
) -> Result<()>
where
    P: SftpProvider + Sync,
{
    let path = path.to_string();
    let content = content.to_string();
    with_sftp_retry(provider, session_id, move |sftp: Arc<SftpSession>| {
        let path = path.clone();
        let content = content.clone();
        async move {
            if content.len() as u64 > MAX_TEXT_FILE_SIZE_BYTES {
                return Err(AppError::Ssh(format!(
                    "Remote file exceeds editable size limit ({MAX_TEXT_FILE_SIZE_BYTES} bytes)"
                )));
            }

            let mut file = sftp
                .open_with_flags(
                    path.clone(),
                    OpenFlags::CREATE | OpenFlags::WRITE | OpenFlags::TRUNCATE,
                )
                .await
                .map_err(|error| {
                    AppError::Ssh(format!("Open remote file for write failed - {error}"))
                })?;
            file.write_all(content.as_bytes())
                .await
                .map_err(|error| AppError::Ssh(format!("Write remote file failed - {error}")))?;
            file.shutdown().await.map_err(|error| {
                AppError::Ssh(format!("Finalize remote file write failed - {error}"))
            })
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
