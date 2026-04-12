use rusqlite::params;
use serde_json::Value;

use crate::ai::models::{ProviderKind, ProviderThreadSessionDto};
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::unix_timestamp_ms;

use super::{value_from_str, value_to_string};

pub fn get_thread_session(
    thread_id: &str,
    provider_id: &str,
) -> Result<Option<ProviderThreadSessionDto>> {
    db::query_optional(
        "SELECT thread_id, provider_id, provider_kind, session_id, workspace_root, config_hash, metadata_json, updated_at
         FROM ai_provider_thread_sessions
         WHERE thread_id = ?1 AND provider_id = ?2",
        params![thread_id, provider_id],
        map_thread_session,
    )
}

pub fn list_thread_sessions_by_kind(
    provider_kind: ProviderKind,
) -> Result<Vec<ProviderThreadSessionDto>> {
    db::query_list(
        "SELECT thread_id, provider_id, provider_kind, session_id, workspace_root, config_hash, metadata_json, updated_at
         FROM ai_provider_thread_sessions
         WHERE provider_kind = ?1",
        params![provider_kind_to_db(provider_kind)],
        map_thread_session,
    )
}

pub fn upsert_thread_session(session: &ProviderThreadSessionDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_provider_thread_sessions (
           thread_id, provider_id, provider_kind, session_id, workspace_root, config_hash, metadata_json, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(thread_id, provider_id) DO UPDATE SET
           provider_kind = excluded.provider_kind,
           session_id = excluded.session_id,
           workspace_root = excluded.workspace_root,
           config_hash = excluded.config_hash,
           metadata_json = excluded.metadata_json,
           updated_at = excluded.updated_at",
        params![
            session.thread_id,
            session.provider_id,
            provider_kind_to_db(session.provider_kind),
            session.session_id,
            session.workspace_root,
            session.config_hash,
            value_to_string(&session.metadata, "provider_thread_session.metadata")?,
            session.updated_at,
        ],
    )?;
    Ok(())
}

pub fn bind_thread_session(
    thread_id: &str,
    provider_id: &str,
    provider_kind: ProviderKind,
    session_id: &str,
    workspace_root: &str,
    config_hash: &str,
    metadata: &Value,
) -> Result<ProviderThreadSessionDto> {
    let session = ProviderThreadSessionDto {
        thread_id: thread_id.to_string(),
        provider_id: provider_id.to_string(),
        provider_kind,
        session_id: session_id.to_string(),
        workspace_root: workspace_root.to_string(),
        config_hash: config_hash.to_string(),
        metadata: metadata.clone(),
        updated_at: unix_timestamp_ms() as i64,
    };
    upsert_thread_session(&session)?;
    Ok(session)
}

pub fn delete_thread_session(thread_id: &str, provider_id: &str) -> Result<()> {
    db::execute(
        "DELETE FROM ai_provider_thread_sessions WHERE thread_id = ?1 AND provider_id = ?2",
        params![thread_id, provider_id],
    )?;
    Ok(())
}

fn map_thread_session(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProviderThreadSessionDto> {
    Ok(ProviderThreadSessionDto {
        thread_id: row.get(0)?,
        provider_id: row.get(1)?,
        provider_kind: provider_kind_from_db(&row.get::<_, String>(2)?).map_err(to_sql_error)?,
        session_id: row.get(3)?,
        workspace_root: row.get(4)?,
        config_hash: row.get(5)?,
        metadata: value_from_str(
            &row.get::<_, String>(6)?,
            "ai_provider_thread_sessions.metadata_json",
        )
        .map_err(to_sql_error)?,
        updated_at: row.get(7)?,
    })
}

fn provider_kind_to_db(kind: ProviderKind) -> &'static str {
    match kind {
        ProviderKind::Codex => "codex",
        ProviderKind::ClaudeCode => "claudeCode",
        ProviderKind::Local => "local",
    }
}

fn provider_kind_from_db(value: &str) -> Result<ProviderKind> {
    match value {
        "codex" => Ok(ProviderKind::Codex),
        "claudeCode" => Ok(ProviderKind::ClaudeCode),
        "local" => Ok(ProviderKind::Local),
        other => Err(AppError::Database(format!(
            "Unsupported provider kind `{other}`"
        ))),
    }
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
