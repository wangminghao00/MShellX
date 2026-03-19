use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::db;
use crate::errors::{AppError, Result};

pub(crate) fn upsert_runtime_snapshot(
    descriptor: &RuntimeSessionDescriptor,
    status: &str,
    last_error: Option<&str>,
) -> Result<()> {
    let now = crate::utils::unix_timestamp_ms() as i64;
    let capabilities_json = serde_json::to_string(&descriptor.capabilities).map_err(|error| {
        AppError::Other(format!("Serialize runtime capabilities failed - {error}"))
    })?;
    db::execute(
        "INSERT INTO runtime_session_snapshots (
            session_id, connection_id, session_type, host, port, display_name,
            capabilities_json, status, last_error, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)
         ON CONFLICT(session_id) DO UPDATE SET
            connection_id = excluded.connection_id,
            session_type = excluded.session_type,
            host = excluded.host,
            port = excluded.port,
            display_name = excluded.display_name,
            capabilities_json = excluded.capabilities_json,
            status = excluded.status,
            last_error = excluded.last_error,
            updated_at = excluded.updated_at",
        rusqlite::params![
            descriptor.session_id,
            descriptor.connection_id,
            format!("{:?}", descriptor.session_type).to_lowercase(),
            descriptor.host,
            descriptor.port.map(i64::from),
            descriptor.display_name,
            capabilities_json,
            status,
            last_error.unwrap_or(""),
            now
        ],
    )
    .map(|_| ())
}

pub(crate) fn delete_runtime_snapshot(session_id: &str) -> Result<()> {
    db::execute(
        "DELETE FROM runtime_session_snapshots WHERE session_id = ?1",
        rusqlite::params![session_id],
    )
    .map(|_| ())
}

pub(crate) fn list_recoverable_connection_ids() -> Result<Vec<String>> {
    db::query_list(
        "SELECT DISTINCT connection_id
         FROM runtime_session_snapshots
         WHERE status = 'open'
           AND connection_id IS NOT NULL
           AND trim(connection_id) <> ''
         ORDER BY updated_at ASC",
        [],
        |row| row.get::<_, String>(0),
    )
}
