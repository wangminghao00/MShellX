use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};

use dashmap::DashMap;
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::OpenFlags;
use tauri::AppHandle;
use tokio::fs::{self, File, OpenOptions};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};

use crate::db;
use crate::errors::{AppError, Result};
use crate::utils;

use super::progress::{clear_progress_checkpoint, emit_sftp_progress};
use super::provider::SftpProvider;
use super::retry::with_transfer_retry;

const TRANSFER_BUFFER_SIZE: usize = 64 * 1024;
static CANCEL_FLAGS: OnceLock<DashMap<String, Arc<AtomicBool>>> = OnceLock::new();

fn cancel_flags() -> &'static DashMap<String, Arc<AtomicBool>> {
    CANCEL_FLAGS.get_or_init(DashMap::new)
}

pub fn cancel_transfer(task_id: &str) -> bool {
    if let Some(flag) = cancel_flags().get(task_id) {
        flag.value().store(true, Ordering::SeqCst);
        mark_transfer_status(task_id, "canceled", "Transfer cancelled");
        return true;
    }
    false
}

fn begin_transfer(task_id: &str) -> Arc<AtomicBool> {
    let flag = Arc::new(AtomicBool::new(false));
    cancel_flags().insert(task_id.to_string(), flag.clone());
    flag
}

fn end_transfer(task_id: &str) {
    cancel_flags().remove(task_id);
    clear_progress_checkpoint(task_id);
}

fn ensure_not_cancelled(flag: &AtomicBool) -> Result<()> {
    if flag.load(Ordering::SeqCst) {
        return Err(AppError::Ssh("Transfer cancelled".to_string()));
    }
    Ok(())
}

fn build_default_task_id(direction: &str, session_id: &str, path: &str) -> String {
    format!("{direction}:{session_id}:{path}:{}", utils::generate_id())
}

pub(super) async fn upload<P>(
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
    let task_id = task_id
        .map(ToString::to_string)
        .unwrap_or_else(|| build_default_task_id("upload", session_id, remote_path));
    let cancel_flag = begin_transfer(&task_id);
    persist_transfer_bootstrap(&task_id, session_id, "upload", remote_path);
    let session_id = session_id.to_string();
    let retry_session_id = session_id.clone();
    let local_path = local_path.to_string();
    let remote_path = remote_path.to_string();
    let retry_task_id = task_id.clone();

    let result = with_transfer_retry(provider, &retry_session_id, move |sftp| {
        upload_once(
            sftp,
            retry_task_id.clone(),
            session_id.clone(),
            local_path.clone(),
            remote_path.clone(),
            cancel_flag.clone(),
            app.clone(),
        )
    })
    .await;

    match &result {
        Ok(_) => {}
        Err(error) => {
            if is_cancelled_error(error) {
                mark_transfer_status(&task_id, "canceled", "Transfer cancelled");
            } else {
                mark_transfer_status(&task_id, "failed", &error.to_string());
            }
        }
    }
    end_transfer(&task_id);
    result
}

pub(super) async fn download<P>(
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
    let task_id = task_id
        .map(ToString::to_string)
        .unwrap_or_else(|| build_default_task_id("download", session_id, remote_path));
    let cancel_flag = begin_transfer(&task_id);
    persist_transfer_bootstrap(&task_id, session_id, "download", remote_path);
    let session_id = session_id.to_string();
    let retry_session_id = session_id.clone();
    let remote_path = remote_path.to_string();
    let local_path = local_path.to_string();
    let retry_task_id = task_id.clone();

    let result = with_transfer_retry(provider, &retry_session_id, move |sftp| {
        download_once(
            sftp,
            retry_task_id.clone(),
            session_id.clone(),
            remote_path.clone(),
            local_path.clone(),
            cancel_flag.clone(),
            app.clone(),
        )
    })
    .await;

    match &result {
        Ok(_) => {}
        Err(error) => {
            if is_cancelled_error(error) {
                mark_transfer_status(&task_id, "canceled", "Transfer cancelled");
            } else {
                mark_transfer_status(&task_id, "failed", &error.to_string());
            }
        }
    }
    end_transfer(&task_id);
    result
}

async fn upload_once(
    sftp: Arc<SftpSession>,
    task_id: String,
    session_id: String,
    local_path: String,
    remote_path: String,
    cancel_flag: Arc<AtomicBool>,
    app: AppHandle,
) -> Result<()> {
    ensure_not_cancelled(cancel_flag.as_ref())?;
    let mut local_file = File::open(&local_path)
        .await
        .map_err(|error| AppError::Ssh(format!("Open local upload file failed - {error}")))?;
    let total_size = local_file
        .metadata()
        .await
        .map_err(|error| AppError::Ssh(format!("Read local file metadata failed - {error}")))?
        .len();

    let remote_size = sftp
        .metadata(remote_path.clone())
        .await
        .ok()
        .and_then(|metadata| metadata.size)
        .unwrap_or(0);

    let (start_offset, flags) = if remote_size > 0 && remote_size < total_size {
        (remote_size, OpenFlags::CREATE | OpenFlags::WRITE)
    } else if remote_size == total_size && total_size > 0 {
        emit_sftp_progress(
            &app,
            &task_id,
            &session_id,
            "upload",
            &remote_path,
            total_size,
            total_size,
        );
        return Ok(());
    } else {
        (
            0,
            OpenFlags::CREATE | OpenFlags::WRITE | OpenFlags::TRUNCATE,
        )
    };

    let mut remote_file = sftp
        .open_with_flags(remote_path.clone(), flags)
        .await
        .map_err(|error| AppError::Ssh(format!("Open remote upload target failed - {error}")))?;

    if start_offset > 0 {
        local_file
            .seek(std::io::SeekFrom::Start(start_offset))
            .await
            .map_err(|error| AppError::Ssh(format!("Seek local upload file failed - {error}")))?;
        remote_file
            .seek(std::io::SeekFrom::Start(start_offset))
            .await
            .map_err(|error| {
                AppError::Ssh(format!("Seek remote upload target failed - {error}"))
            })?;
    }

    let mut transferred = start_offset;
    let mut buffer = vec![0_u8; TRANSFER_BUFFER_SIZE];
    emit_sftp_progress(
        &app,
        &task_id,
        &session_id,
        "upload",
        &remote_path,
        transferred,
        total_size,
    );

    loop {
        ensure_not_cancelled(cancel_flag.as_ref())?;
        let size = local_file
            .read(&mut buffer)
            .await
            .map_err(|error| AppError::Ssh(format!("Read local upload chunk failed - {error}")))?;

        if size == 0 {
            break;
        }

        remote_file
            .write_all(&buffer[..size])
            .await
            .map_err(|error| {
                AppError::Ssh(format!("Write remote upload chunk failed - {error}"))
            })?;

        transferred += size as u64;
        emit_sftp_progress(
            &app,
            &task_id,
            &session_id,
            "upload",
            &remote_path,
            transferred,
            total_size,
        );
    }

    remote_file
        .shutdown()
        .await
        .map_err(|error| AppError::Ssh(format!("Finalize remote upload file failed - {error}")))?;

    Ok(())
}

async fn download_once(
    sftp: Arc<SftpSession>,
    task_id: String,
    session_id: String,
    remote_path: String,
    local_path: String,
    cancel_flag: Arc<AtomicBool>,
    app: AppHandle,
) -> Result<()> {
    ensure_not_cancelled(cancel_flag.as_ref())?;
    if let Some(parent) = Path::new(&local_path).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).await.map_err(|error| {
                AppError::Ssh(format!("Prepare local download directory failed - {error}"))
            })?;
        }
    }

    let total_size = sftp
        .metadata(remote_path.clone())
        .await
        .map_err(|error| AppError::Ssh(format!("Read remote download metadata failed - {error}")))?
        .size
        .unwrap_or(0);

    let local_size = fs::metadata(&local_path)
        .await
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    let truncate_local = local_size > total_size;
    let start_offset = if truncate_local {
        0
    } else {
        local_size.min(total_size)
    };

    let mut remote_file = sftp
        .open(remote_path.clone())
        .await
        .map_err(|error| AppError::Ssh(format!("Open remote download source failed - {error}")))?;

    let mut options = OpenOptions::new();
    options.create(true).read(true).write(true);
    if truncate_local {
        options.truncate(true);
    }
    let mut local_file = options
        .open(&local_path)
        .await
        .map_err(|error| AppError::Ssh(format!("Open local download target failed - {error}")))?;

    if start_offset == total_size && total_size > 0 {
        emit_sftp_progress(
            &app,
            &task_id,
            &session_id,
            "download",
            &remote_path,
            total_size,
            total_size,
        );
        return Ok(());
    }

    if start_offset > 0 {
        remote_file
            .seek(std::io::SeekFrom::Start(start_offset))
            .await
            .map_err(|error| {
                AppError::Ssh(format!("Seek remote download source failed - {error}"))
            })?;
        local_file
            .seek(std::io::SeekFrom::Start(start_offset))
            .await
            .map_err(|error| {
                AppError::Ssh(format!("Seek local download target failed - {error}"))
            })?;
    }

    let mut transferred = start_offset;
    let mut buffer = vec![0_u8; TRANSFER_BUFFER_SIZE];
    emit_sftp_progress(
        &app,
        &task_id,
        &session_id,
        "download",
        &remote_path,
        transferred,
        total_size,
    );

    loop {
        ensure_not_cancelled(cancel_flag.as_ref())?;
        let size = remote_file.read(&mut buffer).await.map_err(|error| {
            AppError::Ssh(format!("Read remote download chunk failed - {error}"))
        })?;

        if size == 0 {
            break;
        }

        local_file
            .write_all(&buffer[..size])
            .await
            .map_err(|error| {
                AppError::Ssh(format!("Write local download chunk failed - {error}"))
            })?;

        transferred += size as u64;
        emit_sftp_progress(
            &app,
            &task_id,
            &session_id,
            "download",
            &remote_path,
            transferred,
            total_size,
        );
    }

    local_file
        .flush()
        .await
        .map_err(|error| AppError::Ssh(format!("Finalize local download file failed - {error}")))?;

    Ok(())
}

fn persist_transfer_bootstrap(task_id: &str, session_id: &str, direction: &str, path: &str) {
    let now = utils::unix_timestamp_ms() as i64;
    let _ = db::execute(
        "INSERT INTO transfer_task_state (
            task_id, session_id, direction, path, status, progress, transferred, total, error, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, 'running', 0, 0, 0, '', ?5, ?5)
         ON CONFLICT(task_id) DO UPDATE SET
            session_id = excluded.session_id,
            direction = excluded.direction,
            path = excluded.path,
            status = 'running',
            progress = 0,
            transferred = 0,
            total = 0,
            error = '',
            updated_at = excluded.updated_at",
        rusqlite::params![task_id, session_id, direction, path, now],
    );
}

fn mark_transfer_status(task_id: &str, status: &str, error: &str) {
    clear_progress_checkpoint(task_id);
    let now = utils::unix_timestamp_ms() as i64;
    let _ = db::execute(
        "UPDATE transfer_task_state
         SET status = ?1,
             error = ?2,
             updated_at = ?3
         WHERE task_id = ?4",
        rusqlite::params![status, error, now, task_id],
    );
}

fn is_cancelled_error(error: &AppError) -> bool {
    error
        .to_string()
        .eq_ignore_ascii_case("SSH error: Transfer cancelled")
}
