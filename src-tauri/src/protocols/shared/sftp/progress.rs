use tauri::{AppHandle, Emitter};

use crate::db;
use crate::utils;

use super::types::SftpProgressPayload;

pub const SFTP_PROGRESS_EVENT: &str = "sftp-progress";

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

    let status = if progress >= 100 {
        "completed"
    } else {
        "running"
    };
    let now = utils::unix_timestamp_ms() as i64;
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

    let _ = app.emit(SFTP_PROGRESS_EVENT, payload);
}
