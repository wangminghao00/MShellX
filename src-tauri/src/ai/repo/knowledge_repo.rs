use std::collections::HashSet;

use rusqlite::params;

use crate::ai::models::{
    IngestionJobDto, KnowledgeDocumentRecord, KnowledgeJobStatus, KnowledgeSearchHitDto,
    KnowledgeSourceDto, KnowledgeSourceInputDto, KnowledgeSourceKind,
};
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::{generate_id, unix_timestamp_ms};

use super::{bool_to_int, int_to_bool, value_from_str, value_to_string};

pub fn list_sources() -> Result<Vec<KnowledgeSourceDto>> {
    db::query_list(
        "SELECT source_id, name, kind, location, connection_id, session_id, enabled,
                status, config_json, last_indexed_at, created_at, updated_at
         FROM ai_knowledge_sources
         ORDER BY updated_at DESC, name ASC",
        [],
        map_source,
    )
}

pub fn get_source(source_id: &str) -> Result<Option<KnowledgeSourceDto>> {
    db::query_optional(
        "SELECT source_id, name, kind, location, connection_id, session_id, enabled,
                status, config_json, last_indexed_at, created_at, updated_at
         FROM ai_knowledge_sources
         WHERE source_id = ?1",
        params![source_id],
        map_source,
    )
}

pub fn upsert_source(input: KnowledgeSourceInputDto) -> Result<KnowledgeSourceDto> {
    let now = unix_timestamp_ms() as i64;
    let existing = input.id.as_deref().map(get_source).transpose()?.flatten();
    let source_id = input.id.unwrap_or_else(generate_id);

    db::execute(
        "INSERT INTO ai_knowledge_sources (
           source_id, name, kind, location, connection_id, session_id, enabled, status,
           config_json, last_indexed_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(source_id) DO UPDATE SET
           name = excluded.name,
           kind = excluded.kind,
           location = excluded.location,
           connection_id = excluded.connection_id,
           session_id = excluded.session_id,
           enabled = excluded.enabled,
           config_json = excluded.config_json,
           updated_at = excluded.updated_at",
        params![
            source_id,
            input.name.trim(),
            source_kind_to_db(input.kind),
            input.location.trim(),
            normalize_opt(input.connection_id),
            normalize_opt(input.session_id),
            bool_to_int(input.enabled),
            existing
                .as_ref()
                .map(|item| item.status.as_str())
                .unwrap_or("idle"),
            value_to_string(&input.config, "knowledge_source.config")?,
            existing.as_ref().and_then(|item| item.last_indexed_at),
            existing.as_ref().map(|item| item.created_at).unwrap_or(now),
            now,
        ],
    )?;

    get_source(&source_id)?
        .ok_or_else(|| AppError::Database(format!("Knowledge source `{source_id}` was not saved")))
}

pub fn delete_source(source_id: &str) -> Result<()> {
    db::execute(
        "DELETE FROM ai_knowledge_sources WHERE source_id = ?1",
        params![source_id],
    )?;
    Ok(())
}

pub fn update_source_state(
    source_id: &str,
    status: &str,
    last_indexed_at: Option<i64>,
) -> Result<()> {
    db::execute(
        "UPDATE ai_knowledge_sources
         SET status = ?2,
             last_indexed_at = COALESCE(?3, last_indexed_at),
             updated_at = ?4
         WHERE source_id = ?1",
        params![
            source_id,
            status,
            last_indexed_at,
            unix_timestamp_ms() as i64
        ],
    )?;
    Ok(())
}

pub fn new_ingestion_job(source_id: String) -> IngestionJobDto {
    let now = unix_timestamp_ms() as i64;
    IngestionJobDto {
        id: generate_id(),
        source_id,
        status: KnowledgeJobStatus::Pending,
        step: "pending".to_string(),
        message: String::new(),
        processed_documents: 0,
        processed_chunks: 0,
        created_at: now,
        updated_at: now,
    }
}

pub fn upsert_ingestion_job(job: &IngestionJobDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_ingestion_jobs (
           job_id, source_id, status, step, message, processed_documents, processed_chunks,
           created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(job_id) DO UPDATE SET
           source_id = excluded.source_id,
           status = excluded.status,
           step = excluded.step,
           message = excluded.message,
           processed_documents = excluded.processed_documents,
           processed_chunks = excluded.processed_chunks,
           updated_at = excluded.updated_at",
        params![
            job.id,
            job.source_id,
            job_status_to_db(job.status),
            job.step,
            job.message,
            job.processed_documents,
            job.processed_chunks,
            job.created_at,
            job.updated_at,
        ],
    )?;
    Ok(())
}

pub fn get_ingestion_job(job_id: &str) -> Result<Option<IngestionJobDto>> {
    db::query_optional(
        "SELECT job_id, source_id, status, step, message, processed_documents,
                processed_chunks, created_at, updated_at
         FROM ai_ingestion_jobs
         WHERE job_id = ?1",
        params![job_id],
        map_job,
    )
}

pub fn list_recoverable_ingestion_jobs() -> Result<Vec<IngestionJobDto>> {
    db::query_list(
        "SELECT job_id, source_id, status, step, message, processed_documents,
                processed_chunks, created_at, updated_at
         FROM ai_ingestion_jobs
         WHERE status IN ('pending', 'running')
         ORDER BY updated_at ASC",
        [],
        map_job,
    )
}

pub fn replace_source_documents(
    source_id: &str,
    documents: &[KnowledgeDocumentRecord],
) -> Result<()> {
    db::with_tx(|tx| {
        tx.execute(
            "DELETE FROM ai_knowledge_chunks WHERE source_id = ?1",
            params![source_id],
        )?;
        tx.execute(
            "DELETE FROM ai_knowledge_documents WHERE source_id = ?1",
            params![source_id],
        )?;

        for document in documents {
            let now = unix_timestamp_ms() as i64;
            tx.execute(
                "INSERT INTO ai_knowledge_documents (
                   document_id, source_id, path, title, body_hash, metadata_json, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    document.id,
                    document.source_id,
                    document.path,
                    document.title,
                    document.body_hash,
                    value_to_string(&document.metadata, "knowledge_document.metadata")?,
                    now,
                    now,
                ],
            )?;

            for chunk in &document.chunks {
                tx.execute(
                    "INSERT INTO ai_knowledge_chunks (
                       chunk_id, document_id, source_id, chunk_index, title, content,
                       metadata_json, created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![
                        chunk.id,
                        chunk.document_id,
                        chunk.source_id,
                        chunk.chunk_index,
                        chunk.title,
                        chunk.content,
                        value_to_string(&chunk.metadata, "knowledge_chunk.metadata")?,
                        now,
                        now,
                    ],
                )?;
            }
        }

        Ok(())
    })
}

pub fn search_local_knowledge(query: &str, limit: usize) -> Result<Vec<KnowledgeSearchHitDto>> {
    let needle = query.trim();
    if needle.is_empty() || limit == 0 {
        return Ok(Vec::new());
    }

    let rows = db::query_list(
        "SELECT chunk_id, document_id, source_id, title, content, metadata_json
         FROM ai_knowledge_chunks
         ORDER BY updated_at DESC
         LIMIT 500",
        [],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        },
    )?;

    let lower = needle.to_ascii_lowercase();
    let mut seen = HashSet::new();
    let mut results = Vec::new();
    for (chunk_id, document_id, source_id, title, content, metadata_json) in rows {
        let haystack = format!("{title}\n{content}").to_ascii_lowercase();
        if !haystack.contains(&lower) || !seen.insert(chunk_id.clone()) {
            continue;
        }
        results.push(KnowledgeSearchHitDto {
            source_id,
            document_id,
            chunk_id,
            title,
            snippet: build_snippet(&content, needle),
            score: 1.0,
            citation: value_from_str(&metadata_json, "knowledge_chunk.metadata_json")?,
        });
        if results.len() >= limit {
            break;
        }
    }
    Ok(results)
}

fn map_source(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeSourceDto> {
    Ok(KnowledgeSourceDto {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: source_kind_from_db(&row.get::<_, String>(2)?).map_err(to_sql_error)?,
        location: row.get(3)?,
        connection_id: row.get(4)?,
        session_id: row.get(5)?,
        enabled: int_to_bool(row.get(6)?),
        status: row.get(7)?,
        config: value_from_str(
            &row.get::<_, String>(8)?,
            "ai_knowledge_sources.config_json",
        )
        .map_err(to_sql_error)?,
        last_indexed_at: row.get(9)?,
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

fn map_job(row: &rusqlite::Row<'_>) -> rusqlite::Result<IngestionJobDto> {
    Ok(IngestionJobDto {
        id: row.get(0)?,
        source_id: row.get(1)?,
        status: job_status_from_db(&row.get::<_, String>(2)?).map_err(to_sql_error)?,
        step: row.get(3)?,
        message: row.get(4)?,
        processed_documents: row.get(5)?,
        processed_chunks: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn normalize_opt(value: Option<String>) -> Option<String> {
    value
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
}

fn source_kind_to_db(kind: KnowledgeSourceKind) -> &'static str {
    match kind {
        KnowledgeSourceKind::LocalPath => "localPath",
        KnowledgeSourceKind::RemotePath => "remotePath",
        KnowledgeSourceKind::Scripts => "scripts",
        KnowledgeSourceKind::Tasks => "tasks",
        KnowledgeSourceKind::Connections => "connections",
    }
}

fn source_kind_from_db(value: &str) -> Result<KnowledgeSourceKind> {
    match value {
        "localPath" => Ok(KnowledgeSourceKind::LocalPath),
        "remotePath" => Ok(KnowledgeSourceKind::RemotePath),
        "scripts" => Ok(KnowledgeSourceKind::Scripts),
        "tasks" => Ok(KnowledgeSourceKind::Tasks),
        "connections" => Ok(KnowledgeSourceKind::Connections),
        other => Err(AppError::Database(format!(
            "Unsupported knowledge source kind `{other}`"
        ))),
    }
}

fn job_status_to_db(status: KnowledgeJobStatus) -> &'static str {
    match status {
        KnowledgeJobStatus::Pending => "pending",
        KnowledgeJobStatus::Running => "running",
        KnowledgeJobStatus::Indexed => "indexed",
        KnowledgeJobStatus::Degraded => "degraded",
        KnowledgeJobStatus::Failed => "failed",
        KnowledgeJobStatus::Canceled => "canceled",
    }
}

fn job_status_from_db(value: &str) -> Result<KnowledgeJobStatus> {
    match value {
        "pending" => Ok(KnowledgeJobStatus::Pending),
        "running" => Ok(KnowledgeJobStatus::Running),
        "indexed" => Ok(KnowledgeJobStatus::Indexed),
        "degraded" => Ok(KnowledgeJobStatus::Degraded),
        "failed" => Ok(KnowledgeJobStatus::Failed),
        "canceled" => Ok(KnowledgeJobStatus::Canceled),
        other => Err(AppError::Database(format!(
            "Unsupported ingestion job status `{other}`"
        ))),
    }
}

fn build_snippet(content: &str, query: &str) -> String {
    let lower_query = query.to_ascii_lowercase();
    let lower_content = content.to_ascii_lowercase();
    let index = lower_content.find(&lower_query).unwrap_or(0);
    content
        .chars()
        .skip(index.saturating_sub(120))
        .take(280)
        .collect()
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
