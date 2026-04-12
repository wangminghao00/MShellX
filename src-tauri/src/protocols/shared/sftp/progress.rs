use std::sync::OnceLock;

use dashmap::DashMap;

use crate::db;
use crate::infrastructure::events::{publish_system_topic, SystemTopic};
use crate::utils;

use super::types::{SftpProgressPayload, TransferStatePayload};

const PROGRESS_PERSIST_INTERVAL_MS: i64 = 1000;
const PROGRESS_PERSIST_STEP: u8 = 10;
const PROGRESS_EVENT_EMIT_INTERVAL_MS: i64 = 200;

type ProgressCheckpoint = (u8, i64);

static LAST_PERSISTED_PROGRESS: OnceLock<DashMap<String, ProgressCheckpoint>> = OnceLock::new();
static LAST_EMITTED_PROGRESS: OnceLock<DashMap<String, ProgressCheckpoint>> = OnceLock::new();

fn last_persisted_progress() -> &'static DashMap<String, ProgressCheckpoint> {
    LAST_PERSISTED_PROGRESS.get_or_init(DashMap::new)
}

fn last_emitted_progress() -> &'static DashMap<String, ProgressCheckpoint> {
    LAST_EMITTED_PROGRESS.get_or_init(DashMap::new)
}

fn is_terminal_status(status: &str) -> bool {
    status == "completed" || status == "failed" || status == "canceled"
}

fn should_persist_progress(task_id: &str, progress: u8, status: &str, now: i64) -> bool {
    if is_terminal_status(status) || progress >= 100 {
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

fn should_emit_progress_event(task_id: &str, progress: u8, status: &str, now: i64) -> bool {
    if is_terminal_status(status) || progress >= 100 {
        return true;
    }

    match last_emitted_progress().get(task_id) {
        None => true,
        Some(checkpoint) => {
            let (last_progress, last_at) = *checkpoint.value();
            progress > last_progress && now - last_at >= PROGRESS_EVENT_EMIT_INTERVAL_MS
        }
    }
}

pub(super) fn clear_progress_checkpoint(task_id: &str) {
    last_persisted_progress().remove(task_id);
    last_emitted_progress().remove(task_id);
}

fn emit_transfer_state(payload: &SftpProgressPayload) {
    publish_system_topic(
        SystemTopic::TransferState,
        TransferStatePayload {
            task_id: payload.task_id.clone(),
            session_id: payload.session_id.clone(),
            direction: payload.direction,
            path: payload.path.clone(),
            state: payload.status,
            reason: payload.error.clone(),
        },
    );
}

pub(super) fn emit_sftp_progress(
    task_id: &str,
    session_id: &str,
    direction: &'static str,
    path: &str,
    status: &'static str,
    error: Option<&str>,
    transferred: u64,
    total: u64,
) {
    let progress = if status == "completed" {
        100
    } else if total == 0 {
        0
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
        status,
        error: error.map(ToString::to_string),
        progress,
        transferred,
        total,
    };

    let now = utils::unix_timestamp_ms() as i64;
    if should_persist_progress(&payload.task_id, progress, payload.status, now) {
        let error_value = payload.error.clone().unwrap_or_default();
        let _ = db::execute(
            "INSERT INTO transfer_task_state (
               task_id, session_id, direction, path, status, progress, transferred, total, error, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
             ON CONFLICT(task_id) DO UPDATE SET
               session_id = excluded.session_id,
               direction = excluded.direction,
               path = excluded.path,
               status = excluded.status,
               progress = excluded.progress,
               transferred = excluded.transferred,
               total = excluded.total,
               error = excluded.error,
               updated_at = excluded.updated_at",
            rusqlite::params![
                payload.task_id,
                payload.session_id,
                payload.direction,
                payload.path,
                payload.status,
                i64::from(payload.progress),
                payload.transferred as i64,
                payload.total as i64,
                error_value,
                now
            ],
        );

        if is_terminal_status(payload.status) || progress >= 100 {
            last_persisted_progress().remove(&payload.task_id);
        } else {
            last_persisted_progress().insert(payload.task_id.clone(), (progress, now));
        }
    }

    if should_emit_progress_event(&payload.task_id, progress, payload.status, now) {
        publish_system_topic(SystemTopic::TransferProgress, payload.clone());
        if is_terminal_status(payload.status) {
            emit_transfer_state(&payload);
        }
        if is_terminal_status(payload.status) || progress >= 100 {
            last_emitted_progress().remove(&payload.task_id);
        } else {
            last_emitted_progress().insert(payload.task_id.clone(), (progress, now));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        clear_progress_checkpoint, last_emitted_progress, last_persisted_progress,
        should_emit_progress_event, should_persist_progress,
    };

    #[test]
    fn progress_persist_is_throttled_by_step() {
        let task_id = "progress-step-test";
        clear_progress_checkpoint(task_id);

        assert!(should_persist_progress(task_id, 1, "running", 1_000));
        last_persisted_progress().insert(task_id.to_string(), (1, 1_000));
        assert!(!should_persist_progress(task_id, 5, "running", 1_500));
        assert!(should_persist_progress(task_id, 11, "running", 1_500));

        clear_progress_checkpoint(task_id);
    }

    #[test]
    fn progress_persist_is_throttled_by_time() {
        let task_id = "progress-time-test";
        clear_progress_checkpoint(task_id);

        last_persisted_progress().insert(task_id.to_string(), (20, 1_000));
        assert!(!should_persist_progress(task_id, 25, "running", 1_500));
        assert!(should_persist_progress(task_id, 25, "running", 2_100));
        assert!(should_persist_progress(task_id, 100, "completed", 2_200));

        clear_progress_checkpoint(task_id);
    }

    #[test]
    fn progress_event_emit_is_throttled_by_interval_and_progress_change() {
        let task_id = "progress-emit-test";
        clear_progress_checkpoint(task_id);

        assert!(should_emit_progress_event(task_id, 0, "running", 1_000));
        last_emitted_progress().insert(task_id.to_string(), (0, 1_000));

        assert!(!should_emit_progress_event(task_id, 1, "running", 1_100));
        assert!(!should_emit_progress_event(task_id, 0, "running", 1_300));
        assert!(should_emit_progress_event(task_id, 1, "running", 1_250));
        assert!(should_emit_progress_event(task_id, 100, "completed", 1_260));
        assert!(should_emit_progress_event(task_id, 42, "failed", 1_261));

        clear_progress_checkpoint(task_id);
    }

    #[test]
    fn clear_progress_checkpoint_clears_emit_and_persist_state() {
        let task_id = "progress-clear-test";

        last_persisted_progress().insert(task_id.to_string(), (20, 1_000));
        last_emitted_progress().insert(task_id.to_string(), (15, 1_000));

        clear_progress_checkpoint(task_id);

        assert!(last_persisted_progress().get(task_id).is_none());
        assert!(last_emitted_progress().get(task_id).is_none());
    }
}
