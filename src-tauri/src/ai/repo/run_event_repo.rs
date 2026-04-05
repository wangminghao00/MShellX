use rusqlite::params;
use serde_json::Value;

use crate::ai::models::RunEventDto;
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::{generate_id, unix_timestamp_ms};

use super::{value_from_str, value_to_string};

pub fn list_run_events(run_id: &str) -> Result<Vec<RunEventDto>> {
    db::query_list(
        "SELECT run_event_id, run_id, seq, category, title, detail, data_json, created_at
         FROM ai_run_events
         WHERE run_id = ?1
         ORDER BY seq ASC, created_at ASC",
        params![run_id],
        |row| {
            Ok(RunEventDto {
                id: row.get(0)?,
                run_id: row.get(1)?,
                seq: row.get::<_, i64>(2)? as u64,
                category: row.get(3)?,
                title: row.get(4)?,
                detail: row.get(5)?,
                data: value_from_str(&row.get::<_, String>(6)?, "ai_run_events.data_json")
                    .map_err(to_sql_error)?,
                created_at: row.get(7)?,
            })
        },
    )
}

pub fn append_run_event(
    run_id: &str,
    seq: u64,
    category: &str,
    title: &str,
    detail: &str,
    data: &Value,
) -> Result<RunEventDto> {
    let event = RunEventDto {
        id: generate_id(),
        run_id: run_id.to_string(),
        seq,
        category: category.to_string(),
        title: title.to_string(),
        detail: detail.to_string(),
        data: data.clone(),
        created_at: unix_timestamp_ms() as i64,
    };
    db::execute(
        "INSERT INTO ai_run_events (
           run_event_id, run_id, seq, category, title, detail, data_json, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            event.id,
            event.run_id,
            event.seq as i64,
            event.category,
            event.title,
            event.detail,
            value_to_string(&event.data, "run_event.data")?,
            event.created_at,
        ],
    )?;
    Ok(event)
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
