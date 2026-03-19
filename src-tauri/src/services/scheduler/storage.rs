use rusqlite::params;

use crate::db;
use crate::errors::{AppError, Result};

use super::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskEvent,
};

pub(super) fn list_runs(task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
    if let Some(task_id) = task_id {
        return db::query_list(
            "SELECT task_id, task_name, status, message, created_at FROM scheduler_task_runs WHERE task_id = ?1 ORDER BY created_at DESC LIMIT 50",
            params![task_id],
            |row| {
                Ok(SchedulerTaskEvent {
                    task_id: row.get(0)?,
                    task_name: row.get(1)?,
                    status: row.get(2)?,
                    message: row.get(3)?,
                    created_at: row.get(4)?,
                })
            },
        );
    }

    db::query_list(
        "SELECT task_id, task_name, status, message, created_at FROM scheduler_task_runs ORDER BY created_at DESC LIMIT 100",
        [],
        |row| {
            Ok(SchedulerTaskEvent {
                task_id: row.get(0)?,
                task_name: row.get(1)?,
                status: row.get(2)?,
                message: row.get(3)?,
                created_at: row.get(4)?,
            })
        },
    )
}

pub(super) fn persist_task(task: &SchedulerTaskDefinition) -> Result<()> {
    db::with_tx(|tx| {
        db::tx_execute(
            tx,
            "INSERT INTO scheduler_tasks (id, name, connection_id, cron_expression, enabled, created_at, updated_at, source_task_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               connection_id = excluded.connection_id,
               cron_expression = excluded.cron_expression,
               enabled = excluded.enabled,
               source_task_json = excluded.source_task_json,
               updated_at = excluded.updated_at",
            params![
                task.id,
                task.name,
                task.connection_id,
                task.cron_expression,
                if task.enabled { 1 } else { 0 },
                task.created_at,
                task.updated_at,
                serde_json::to_string(task)
                    .map_err(|error| AppError::Other(format!("Serialize scheduler task failed - {error}")))?,
            ],
        )?;

        db::tx_execute(
            tx,
            "DELETE FROM scheduler_task_steps WHERE task_id = ?1",
            params![task.id],
        )?;

        for (index, step) in task.steps.iter().enumerate() {
            db::tx_execute(
                tx,
                "INSERT INTO scheduler_task_steps (id, task_id, command, condition, step_order) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    step.id,
                    task.id,
                    step.command,
                    condition_to_db(step.condition),
                    index as i64
                ],
            )?;
        }

        Ok(())
    })
}

pub(super) fn delete_task(task_id: &str) -> Result<()> {
    db::execute(
        "DELETE FROM scheduler_tasks WHERE id = ?1",
        params![task_id],
    )
    .map(|_| ())
}

pub(super) fn load_tasks() -> Result<Vec<SchedulerTaskDefinition>> {
    let tasks = db::query_list(
        "SELECT source_task_json FROM scheduler_tasks ORDER BY updated_at DESC",
        [],
        |row| {
            let raw: String = row.get(0)?;
            serde_json::from_str::<SchedulerTaskDefinition>(&raw).map_err(|error| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(error),
                )
            })
        },
    )?;

    tasks.into_iter().map(Ok).collect()
}

pub(super) fn get_run_state(task_id: &str) -> Result<Option<SchedulerRunState>> {
    db::query_optional(
        "SELECT task_id, status, attempt, current_step_index, last_success, last_message, updated_at
         FROM scheduler_run_state
         WHERE task_id = ?1",
        params![task_id],
        |row| {
            Ok(SchedulerRunState {
                task_id: row.get(0)?,
                status: row.get(1)?,
                attempt: row.get(2)?,
                current_step_index: row.get(3)?,
                last_success: row.get::<_, i64>(4)? == 1,
                last_message: row.get(5)?,
                updated_at: row.get(6)?,
            })
        },
    )
}

pub(super) fn upsert_run_state(state: &SchedulerRunState) -> Result<()> {
    db::execute(
        "INSERT INTO scheduler_run_state (task_id, status, attempt, current_step_index, last_success, last_message, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(task_id) DO UPDATE SET
           status = excluded.status,
           attempt = excluded.attempt,
           current_step_index = excluded.current_step_index,
           last_success = excluded.last_success,
           last_message = excluded.last_message,
           updated_at = excluded.updated_at",
        params![
            state.task_id,
            state.status,
            state.attempt,
            state.current_step_index,
            if state.last_success { 1 } else { 0 },
            state.last_message,
            state.updated_at
        ],
    )
    .map(|_| ())
}

pub(super) fn delete_run_state(task_id: &str) -> Result<()> {
    db::execute(
        "DELETE FROM scheduler_run_state WHERE task_id = ?1",
        params![task_id],
    )
    .map(|_| ())
}

pub(super) fn list_incomplete_run_states() -> Result<Vec<SchedulerRunState>> {
    db::query_list(
        "SELECT task_id, status, attempt, current_step_index, last_success, last_message, updated_at
         FROM scheduler_run_state
         WHERE status IN ('running', 'retrying')
         ORDER BY updated_at ASC",
        [],
        |row| {
            Ok(SchedulerRunState {
                task_id: row.get(0)?,
                status: row.get(1)?,
                attempt: row.get(2)?,
                current_step_index: row.get(3)?,
                last_success: row.get::<_, i64>(4)? == 1,
                last_message: row.get(5)?,
                updated_at: row.get(6)?,
            })
        },
    )
}

fn condition_to_db(condition: SchedulerTaskCondition) -> &'static str {
    match condition {
        SchedulerTaskCondition::Always => "always",
        SchedulerTaskCondition::OnSuccess => "onSuccess",
        SchedulerTaskCondition::OnFailure => "onFailure",
    }
}
