use std::sync::OnceLock;

use dashmap::DashMap;
use tauri::{AppHandle, Emitter};

use crate::db;
use crate::utils;

use super::types::SftpProgressPayload;

pub const SFTP_PROGRESS_EVENT: &str = "sftp-progress";
const PROGRESS_PERSIST_INTERVAL_MS: i64 = 1000;
const PROGRESS_PERSIST_STEP: u8 = 10;

type ProgressCheckpoint = (u8, i64);

static LAST_PERSISTED_PROGRESS: OnceLock<DashMap<String, ProgressCheckpoint>> = OnceLock::new();

fn last_persisted_progress() -> &'static DashMap<String, ProgressCheckpoint> {
    LAST_PERSISTED_PROGRESS.get_or_init(DashMap::new)
}

fn should_persist_progress(task_id: &str, progress: u8, now: i64) -> bool {
    if progress >= 100 {
        return true;
    }

    match last_persisted_progress().get(task_id) {
        None => true,
        Some(checkpoint) => {
            let (last_progress, last_at) = *checkpoint.value();
            progress.saturating_sub(last_progress) >= PROGRESS_PERSIST_STEP
                || now - last_at >= PROGRESS_PERSIST_INTERVAL_MS
        }
    }
}

pub(super) fn clear_progress_checkpoint(task_id: &str) {
    last_persisted_progress().remove(task_id);
}

pub(super) fn emit_sftp_progress(
    app: &AppHandle,
    task_id: &str,
    session_id: &str,
    direction: &'static str,
    path: &str,
    transferred: u64,
    total: u64,
) {
    let progress = if total == 0 {
        100
    } else {
        ((transferred as f64 / total as f64) * 100.0)
            .round()
            .clamp(0.0, 100.0) as u8
    };

    let payload = SftpProgressPayload {
        task_id: task_id.to_string(),
        session_id: session_id.to_string(),
        direction,
        path: path.to_string(),
        progress,
        transferred,
        total,
    };

    let now = utils::unix_timestamp_ms() as i64;
    if should_persist_progress(&payload.task_id, progress, now) {
        let status = if progress >= 100 {
            "completed"
        } else {
            "running"
        };
        let _ = db::execute(
            "INSERT INTO transfer_task_state (
               task_id, session_id, direction, path, status, progress, transferred, total, error, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '', ?9, ?9)
             ON CONFLICT(task_id) DO UPDATE SET
               session_id = excluded.session_id,
               direction = excluded.direction,
               path = excluded.path,
               status = excluded.status,
               progress = excluded.progress,
               transferred = excluded.transferred,
               total = excluded.total,
               error = '',
               updated_at = excluded.updated_at",
            rusqlite::params![
                payload.task_id,
                payload.session_id,
                payload.direction,
                payload.path,
                status,
                i64::from(payload.progress),
                payload.transferred as i64,
                payload.total as i64,
                now
            ],
        );

        if progress >= 100 {
            last_persisted_progress().remove(&payload.task_id);
        } else {
            last_persisted_progress().insert(payload.task_id.clone(), (progress, now));
        }
    }

    let _ = app.emit(SFTP_PROGRESS_EVENT, payload);
}

#[cfg(test)]
mod tests {
    use super::{
        clear_progress_checkpoint, last_persisted_progress, should_persist_progress,
    };

    #[test]
    fn progress_persist_is_throttled_by_step() {
        let task_id = "progress-step-test";
        clear_progress_checkpoint(task_id);

        assert!(should_persist_progress(task_id, 1, 1_000));
        last_persisted_progress().insert(task_id.to_string(), (1, 1_000));
        assert!(!should_persist_progress(task_id, 5, 1_500));
        assert!(should_persist_progress(task_id, 11, 1_500));

        clear_progress_checkpoint(task_id);
    }

    #[test]
    fn progress_persist_is_throttled_by_time() {
        let task_id = "progress-time-test";
        clear_progress_checkpoint(task_id);

        last_persisted_progress().insert(task_id.to_string(), (20, 1_000));
        assert!(!should_persist_progress(task_id, 25, 1_500));
        assert!(should_persist_progress(task_id, 25, 2_100));
        assert!(should_persist_progress(task_id, 100, 2_200));

        clear_progress_checkpoint(task_id);
    }
}
