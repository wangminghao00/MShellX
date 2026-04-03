use rusqlite::params;

use crate::db;
use crate::errors::{AppError, Result};

use super::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskEvent,
    SchedulerTaskSchedule, SchedulerTaskScheduleKind, SchedulerTaskStep,
};

pub(super) fn list_runs(task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
    if let Some(task_id) = task_id {
        return db::query_list(
            "SELECT task_id, task_name, status, message, created_at
             FROM scheduler_task_runs
             WHERE task_id = ?1
             ORDER BY created_at DESC
             LIMIT 50",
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
        "SELECT task_id, task_name, status, message, created_at
         FROM scheduler_task_runs
         ORDER BY created_at DESC
         LIMIT 100",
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
            "INSERT INTO scheduler_tasks (
                id,
                name,
                connection_id,
                schedule_kind,
                schedule_every,
                schedule_hour,
                schedule_minute,
                enabled,
                max_retries,
                retry_delay_seconds,
                created_at,
                updated_at
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               connection_id = excluded.connection_id,
               schedule_kind = excluded.schedule_kind,
               schedule_every = excluded.schedule_every,
               schedule_hour = excluded.schedule_hour,
               schedule_minute = excluded.schedule_minute,
               enabled = excluded.enabled,
               max_retries = excluded.max_retries,
               retry_delay_seconds = excluded.retry_delay_seconds,
               updated_at = excluded.updated_at",
            params![
                task.id,
                task.name,
                task.connection_id,
                schedule_kind_to_db(task.schedule.kind),
                i64::from(task.schedule.every),
                i64::from(task.schedule.hour),
                i64::from(task.schedule.minute),
                if task.enabled { 1 } else { 0 },
                i64::from(task.max_retries),
                task.retry_delay_seconds as i64,
                task.created_at,
                task.updated_at,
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
                "INSERT INTO scheduler_task_steps (
                    id,
                    task_id,
                    script_id,
                    condition,
                    step_order
                 )
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    step.id,
                    task.id,
                    step.script_id,
                    condition_to_db(step.condition),
                    index as i64,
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
    db::with_tx(|tx| {
        let task_rows = tx.query_list(
            "SELECT
                id,
                name,
                connection_id,
                schedule_kind,
                schedule_every,
                schedule_hour,
                schedule_minute,
                enabled,
                max_retries,
                retry_delay_seconds,
                created_at,
                updated_at
             FROM scheduler_tasks
             ORDER BY updated_at DESC",
            [],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                    row.get::<_, i64>(5)?,
                    row.get::<_, i64>(6)?,
                    row.get::<_, i64>(7)?,
                    row.get::<_, i64>(8)?,
                    row.get::<_, i64>(9)?,
                    row.get::<_, i64>(10)?,
                    row.get::<_, i64>(11)?,
                ))
            },
        )?;

        let mut tasks = Vec::with_capacity(task_rows.len());
        for (
            id,
            name,
            connection_id,
            raw_schedule_kind,
            schedule_every,
            schedule_hour,
            schedule_minute,
            enabled,
            max_retries,
            retry_delay_seconds,
            created_at,
            updated_at,
        ) in task_rows
        {
            let step_rows = tx.query_list(
                "SELECT id, script_id, condition
                 FROM scheduler_task_steps
                 WHERE task_id = ?1
                 ORDER BY step_order ASC",
                params![id.as_str()],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )?;

            let steps = step_rows
                .into_iter()
                .map(|(step_id, script_id, raw_condition)| {
                    Ok(SchedulerTaskStep {
                        id: step_id,
                        script_id,
                        condition: condition_from_db(&raw_condition)?,
                    })
                })
                .collect::<Result<Vec<_>>>()?;

            tasks.push(SchedulerTaskDefinition {
                id,
                name,
                connection_id,
                schedule: SchedulerTaskSchedule {
                    kind: schedule_kind_from_db(&raw_schedule_kind)?,
                    every: non_negative_i64_to_u32(schedule_every, "schedule_every")?,
                    hour: non_negative_i64_to_u32(schedule_hour, "schedule_hour")?,
                    minute: non_negative_i64_to_u32(schedule_minute, "schedule_minute")?,
                },
                enabled: enabled == 1,
                max_retries: non_negative_i64_to_u32(max_retries, "max_retries")?,
                retry_delay_seconds: positive_i64_to_u64(
                    retry_delay_seconds,
                    "retry_delay_seconds",
                )?,
                steps,
                created_at,
                updated_at,
            });
        }

        Ok(tasks)
    })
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
        "INSERT INTO scheduler_run_state (
            task_id,
            status,
            attempt,
            current_step_index,
            last_success,
            last_message,
            updated_at
         )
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
            state.updated_at,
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

fn schedule_kind_to_db(kind: SchedulerTaskScheduleKind) -> &'static str {
    match kind {
        SchedulerTaskScheduleKind::Minutes => "minutes",
        SchedulerTaskScheduleKind::Hours => "hours",
        SchedulerTaskScheduleKind::Daily => "daily",
    }
}

fn schedule_kind_from_db(value: &str) -> Result<SchedulerTaskScheduleKind> {
    match value {
        "minutes" => Ok(SchedulerTaskScheduleKind::Minutes),
        "hours" => Ok(SchedulerTaskScheduleKind::Hours),
        "daily" => Ok(SchedulerTaskScheduleKind::Daily),
        other => Err(AppError::Database(format!(
            "Unsupported scheduler schedule kind `{other}`"
        ))),
    }
}

fn condition_from_db(raw: &str) -> Result<SchedulerTaskCondition> {
    match raw {
        "always" => Ok(SchedulerTaskCondition::Always),
        "onSuccess" => Ok(SchedulerTaskCondition::OnSuccess),
        "onFailure" => Ok(SchedulerTaskCondition::OnFailure),
        _ => Err(AppError::InvalidPayload(format!(
            "Unsupported scheduler task condition `{raw}`"
        ))),
    }
}

fn non_negative_i64_to_u32(value: i64, field: &str) -> Result<u32> {
    u32::try_from(value).map_err(|_| {
        AppError::InvalidPayload(format!(
            "scheduler field `{field}` must be a non-negative integer"
        ))
    })
}

fn positive_i64_to_u64(value: i64, field: &str) -> Result<u64> {
    let converted = u64::try_from(value).map_err(|_| {
        AppError::InvalidPayload(format!(
            "scheduler field `{field}` must be a positive integer"
        ))
    })?;
    if converted == 0 {
        return Err(AppError::InvalidPayload(format!(
            "scheduler field `{field}` must be greater than 0"
        )));
    }
    Ok(converted)
}
