use std::path::PathBuf;

use rusqlite::params;
use rusqlite::types::Type;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{json, Value};

use crate::db;
use crate::errors::{AppError, Result};
use crate::host::resolve_host_paths;
use crate::utils::{generate_id, unix_timestamp_ms};

use super::types::{
    AgentRunDto, AgentRunStatus, AgentStepDto, AgentStepStatus, ChatMessageDto, ChatOptionsDto,
    ChatThreadDto, ExecutionPolicyDto, ExecutionPolicyInputDto, IngestionJobDto,
    KnowledgeChunkRecord, KnowledgeDocumentRecord, KnowledgeJobStatus, KnowledgeSearchHitDto,
    KnowledgeSourceDto, KnowledgeSourceInputDto, ModelRouteDto, ModelRouteInputDto,
    ProviderHealthDto, ProviderHealthStatus, ProviderKind, ProviderProfileDto,
    ProviderProfileInputDto, RouteKind, ThreadDetailDto, ToolCallRecordDto, VectorStoreProfileDto,
    VectorStoreProfileInputDto,
};

pub fn list_provider_profiles() -> Result<Vec<ProviderProfileDto>> {
    db::query_list(
        "SELECT profile_id, name, kind, base_url, default_model, default_embedding_model,
                enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_provider_profiles
         ORDER BY updated_at DESC, name ASC",
        [],
        |row| {
            Ok(ProviderProfileDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::ProviderKind>(&row.get::<_, String>(2)?)?,
                base_url: row.get(3)?,
                default_model: row.get(4)?,
                default_embedding_model: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                timeout_ms: row.get::<_, i64>(7)? as u64,
                max_retries: row.get::<_, i64>(8)? as u32,
                secret_ref: row.get(9)?,
                has_secret: true,
                config: parse_json_value(&row.get::<_, String>(10)?)?,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        },
    )
    .and_then(mask_provider_secrets)
}

fn mask_provider_secrets(items: Vec<ProviderProfileDto>) -> Result<Vec<ProviderProfileDto>> {
    items.into_iter()
        .map(|mut item| {
            item.has_secret = if item.kind == ProviderKind::Codex {
                false
            } else {
                super::secrets::has_secret(&item.secret_ref)?
            };
            super::codex_config::hydrate_profile(item)
        })
        .collect()
}

pub fn get_provider_profile(id: &str) -> Result<Option<ProviderProfileDto>> {
    let item = db::query_optional(
        "SELECT profile_id, name, kind, base_url, default_model, default_embedding_model,
                enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_provider_profiles
         WHERE profile_id = ?1",
        params![id],
        |row| {
            Ok(ProviderProfileDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::ProviderKind>(&row.get::<_, String>(2)?)?,
                base_url: row.get(3)?,
                default_model: row.get(4)?,
                default_embedding_model: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                timeout_ms: row.get::<_, i64>(7)? as u64,
                max_retries: row.get::<_, i64>(8)? as u32,
                secret_ref: row.get(9)?,
                has_secret: true,
                config: parse_json_value(&row.get::<_, String>(10)?)?,
                created_at: row.get(11)?,
                updated_at: row.get(12)?,
            })
        },
    )?;
    item.map(|mut profile| {
        profile.has_secret = if profile.kind == ProviderKind::Codex {
            false
        } else {
            super::secrets::has_secret(&profile.secret_ref)?
        };
        super::codex_config::hydrate_profile(profile)
    })
    .transpose()
}

pub fn upsert_provider_profile(input: ProviderProfileInputDto) -> Result<ProviderProfileDto> {
    let now = unix_timestamp_ms() as i64;
    let profile_id = normalize_id(input.id);
    let secret_ref = if input.kind == ProviderKind::Codex {
        String::new()
    } else {
        format!("ai.provider.{profile_id}.api-key")
    };
    if input.kind != ProviderKind::Codex {
        if let Some(secret) = input.api_key.as_deref() {
            if !secret.trim().is_empty() {
                super::secrets::set_secret(&secret_ref, secret)?;
            }
        }
    } else if let Some(existing) = get_provider_profile(&profile_id)? {
        if !existing.secret_ref.trim().is_empty() {
            let _ = super::secrets::delete_secret(&existing.secret_ref);
        }
    }
    if input.kind != ProviderKind::Codex {
        if let Some(existing) = get_provider_profile(&profile_id)? {
            if existing.kind == ProviderKind::Codex && !existing.secret_ref.trim().is_empty() {
                let _ = super::secrets::delete_secret(&existing.secret_ref);
            }
        }
    }
    db::execute(
        "INSERT INTO ai_provider_profiles (
            profile_id, name, kind, base_url, default_model, default_embedding_model, enabled,
            timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)
         ON CONFLICT(profile_id) DO UPDATE SET
            name = excluded.name,
            kind = excluded.kind,
            base_url = excluded.base_url,
            default_model = excluded.default_model,
            default_embedding_model = excluded.default_embedding_model,
            enabled = excluded.enabled,
            timeout_ms = excluded.timeout_ms,
            max_retries = excluded.max_retries,
            secret_ref = excluded.secret_ref,
            config_json = excluded.config_json,
            updated_at = excluded.updated_at",
        params![
            profile_id,
            input.name.trim(),
            db_enum_text(input.kind)?,
            normalize_url(&input.base_url),
            input.default_model.trim(),
            input.default_embedding_model.trim(),
            bool_to_int(input.enabled),
            normalize_timeout(input.timeout_ms),
            normalize_retries(input.max_retries),
            secret_ref,
            json_string(&input.config)?,
            now
        ],
    )?;
    get_provider_profile(&profile_id)?.ok_or_else(|| {
        AppError::Other(format!("AI provider profile disappeared after upsert: {profile_id}"))
    })
}

pub fn delete_provider_profile(id: &str) -> Result<()> {
    if let Some(profile) = get_provider_profile(id)? {
        if profile.kind != ProviderKind::Codex && !profile.secret_ref.trim().is_empty() {
            let _ = super::secrets::delete_secret(&profile.secret_ref);
        }
    }
    db::execute(
        "DELETE FROM ai_provider_profiles WHERE profile_id = ?1",
        params![id],
    )?;
    db::execute(
        "DELETE FROM ai_provider_health WHERE profile_id = ?1",
        params![id],
    )?;
    Ok(())
}

pub fn get_provider_health(profile_id: &str) -> Result<Option<ProviderHealthDto>> {
    db::query_optional(
        "SELECT profile_id, status, last_error, consecutive_failures, circuit_open_until, updated_at
         FROM ai_provider_health
         WHERE profile_id = ?1",
        params![profile_id],
        |row| {
            Ok(ProviderHealthDto {
                profile_id: row.get(0)?,
                status: parse_db_enum::<ProviderHealthStatus>(&row.get::<_, String>(1)?)?,
                last_error: row.get(2)?,
                consecutive_failures: row.get::<_, i64>(3)? as u32,
                circuit_open_until: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
}

pub fn upsert_provider_health(entry: &ProviderHealthDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_provider_health (
            profile_id, status, last_error, consecutive_failures, circuit_open_until, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(profile_id) DO UPDATE SET
            status = excluded.status,
            last_error = excluded.last_error,
            consecutive_failures = excluded.consecutive_failures,
            circuit_open_until = excluded.circuit_open_until,
            updated_at = excluded.updated_at",
        params![
            entry.profile_id,
            db_enum_text(entry.status)?,
            entry.last_error,
            i64::from(entry.consecutive_failures),
            entry.circuit_open_until,
            entry.updated_at
        ],
    )?;
    Ok(())
}

pub fn list_model_routes() -> Result<Vec<ModelRouteDto>> {
    db::query_list(
        "SELECT route_id, name, route_kind, entries_json, created_at, updated_at
         FROM ai_routes
         ORDER BY route_kind ASC, updated_at DESC, name ASC",
        [],
        |row| {
            Ok(ModelRouteDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<RouteKind>(&row.get::<_, String>(2)?)?,
                entries: parse_json_value(&row.get::<_, String>(3)?)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
}

pub fn get_model_route(id: &str) -> Result<Option<ModelRouteDto>> {
    db::query_optional(
        "SELECT route_id, name, route_kind, entries_json, created_at, updated_at
         FROM ai_routes
         WHERE route_id = ?1",
        params![id],
        |row| {
            Ok(ModelRouteDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<RouteKind>(&row.get::<_, String>(2)?)?,
                entries: parse_json_value(&row.get::<_, String>(3)?)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
}

pub fn upsert_model_route(input: ModelRouteInputDto) -> Result<ModelRouteDto> {
    let now = unix_timestamp_ms() as i64;
    let route_id = normalize_id(input.id);
    let mut entries = input.entries;
    entries.sort_by_key(|entry| entry.priority);
    db::execute(
        "INSERT INTO ai_routes (
            route_id, name, route_kind, entries_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT(route_id) DO UPDATE SET
            name = excluded.name,
            route_kind = excluded.route_kind,
            entries_json = excluded.entries_json,
            updated_at = excluded.updated_at",
        params![
            route_id,
            input.name.trim(),
            db_enum_text(input.kind)?,
            json_string(&entries)?,
            now
        ],
    )?;
    get_model_route(&route_id)?
        .ok_or_else(|| AppError::Other(format!("AI route disappeared after upsert: {route_id}")))
}

pub fn delete_model_route(id: &str) -> Result<()> {
    db::execute("DELETE FROM ai_routes WHERE route_id = ?1", params![id])?;
    Ok(())
}

pub fn list_vector_store_profiles() -> Result<Vec<VectorStoreProfileDto>> {
    db::query_list(
        "SELECT profile_id, name, kind, base_url, collection_name, enabled, timeout_ms,
                max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_vector_store_profiles
         ORDER BY updated_at DESC, name ASC",
        [],
        |row| {
            Ok(VectorStoreProfileDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::VectorStoreKind>(&row.get::<_, String>(2)?)?,
                base_url: row.get(3)?,
                collection_name: row.get(4)?,
                enabled: row.get::<_, i64>(5)? != 0,
                timeout_ms: row.get::<_, i64>(6)? as u64,
                max_retries: row.get::<_, i64>(7)? as u32,
                secret_ref: row.get(8)?,
                has_secret: true,
                config: parse_json_value(&row.get::<_, String>(9)?)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            })
        },
    )
    .and_then(mask_vector_store_secrets)
}

fn mask_vector_store_secrets(
    items: Vec<VectorStoreProfileDto>,
) -> Result<Vec<VectorStoreProfileDto>> {
    items.into_iter()
        .map(|mut item| {
            item.has_secret = super::secrets::has_secret(&item.secret_ref)?;
            Ok(item)
        })
        .collect()
}

pub fn get_vector_store_profile(id: &str) -> Result<Option<VectorStoreProfileDto>> {
    let item = db::query_optional(
        "SELECT profile_id, name, kind, base_url, collection_name, enabled, timeout_ms,
                max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_vector_store_profiles
         WHERE profile_id = ?1",
        params![id],
        |row| {
            Ok(VectorStoreProfileDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::VectorStoreKind>(&row.get::<_, String>(2)?)?,
                base_url: row.get(3)?,
                collection_name: row.get(4)?,
                enabled: row.get::<_, i64>(5)? != 0,
                timeout_ms: row.get::<_, i64>(6)? as u64,
                max_retries: row.get::<_, i64>(7)? as u32,
                secret_ref: row.get(8)?,
                has_secret: true,
                config: parse_json_value(&row.get::<_, String>(9)?)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            })
        },
    )?;
    item.map(|mut profile| {
        profile.has_secret = super::secrets::has_secret(&profile.secret_ref)?;
        Ok(profile)
    })
    .transpose()
}

pub fn upsert_vector_store_profile(
    input: VectorStoreProfileInputDto,
) -> Result<VectorStoreProfileDto> {
    let now = unix_timestamp_ms() as i64;
    let profile_id = normalize_id(input.id);
    let secret_ref = format!("ai.vector-store.{profile_id}.api-key");
    if let Some(secret) = input.api_key.as_deref() {
        if !secret.trim().is_empty() {
            super::secrets::set_secret(&secret_ref, secret)?;
        }
    }
    db::execute(
        "INSERT INTO ai_vector_store_profiles (
            profile_id, name, kind, base_url, collection_name, enabled, timeout_ms,
            max_retries, secret_ref, config_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
         ON CONFLICT(profile_id) DO UPDATE SET
            name = excluded.name,
            kind = excluded.kind,
            base_url = excluded.base_url,
            collection_name = excluded.collection_name,
            enabled = excluded.enabled,
            timeout_ms = excluded.timeout_ms,
            max_retries = excluded.max_retries,
            secret_ref = excluded.secret_ref,
            config_json = excluded.config_json,
            updated_at = excluded.updated_at",
        params![
            profile_id,
            input.name.trim(),
            db_enum_text(input.kind)?,
            normalize_url(&input.base_url),
            input.collection_name.trim(),
            bool_to_int(input.enabled),
            normalize_timeout(input.timeout_ms),
            normalize_retries(input.max_retries),
            secret_ref,
            json_string(&input.config)?,
            now
        ],
    )?;
    get_vector_store_profile(&profile_id)?.ok_or_else(|| {
        AppError::Other(format!(
            "AI vector store profile disappeared after upsert: {profile_id}"
        ))
    })
}

pub fn delete_vector_store_profile(id: &str) -> Result<()> {
    if let Some(profile) = get_vector_store_profile(id)? {
        let _ = super::secrets::delete_secret(&profile.secret_ref);
    }
    db::execute(
        "DELETE FROM ai_vector_store_profiles WHERE profile_id = ?1",
        params![id],
    )?;
    Ok(())
}

pub fn list_knowledge_sources() -> Result<Vec<KnowledgeSourceDto>> {
    db::query_list(
        "SELECT source_id, name, kind, location, connection_id, session_id, enabled, status,
                config_json, last_indexed_at, created_at, updated_at
         FROM ai_knowledge_sources
         ORDER BY updated_at DESC, name ASC",
        [],
        |row| {
            Ok(KnowledgeSourceDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::KnowledgeSourceKind>(
                    &row.get::<_, String>(2)?,
                )?,
                location: row.get(3)?,
                connection_id: row.get(4)?,
                session_id: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                status: row.get(7)?,
                config: parse_json_value(&row.get::<_, String>(8)?)?,
                last_indexed_at: row.get(9)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            })
        },
    )
}

pub fn get_knowledge_source(id: &str) -> Result<Option<KnowledgeSourceDto>> {
    db::query_optional(
        "SELECT source_id, name, kind, location, connection_id, session_id, enabled, status,
                config_json, last_indexed_at, created_at, updated_at
         FROM ai_knowledge_sources
         WHERE source_id = ?1",
        params![id],
        |row| {
            Ok(KnowledgeSourceDto {
                id: row.get(0)?,
                name: row.get(1)?,
                kind: parse_db_enum::<super::types::KnowledgeSourceKind>(
                    &row.get::<_, String>(2)?,
                )?,
                location: row.get(3)?,
                connection_id: row.get(4)?,
                session_id: row.get(5)?,
                enabled: row.get::<_, i64>(6)? != 0,
                status: row.get(7)?,
                config: parse_json_value(&row.get::<_, String>(8)?)?,
                last_indexed_at: row.get(9)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            })
        },
    )
}

pub fn upsert_knowledge_source(input: KnowledgeSourceInputDto) -> Result<KnowledgeSourceDto> {
    let now = unix_timestamp_ms() as i64;
    let source_id = normalize_id(input.id);
    db::execute(
        "INSERT INTO ai_knowledge_sources (
            source_id, name, kind, location, connection_id, session_id, enabled, status,
            config_json, last_indexed_at, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'idle', ?8, NULL, ?9, ?9)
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
            db_enum_text(input.kind)?,
            input.location.trim(),
            input.connection_id,
            input.session_id,
            bool_to_int(input.enabled),
            json_string(&input.config)?,
            now
        ],
    )?;
    get_knowledge_source(&source_id)?.ok_or_else(|| {
        AppError::Other(format!("AI knowledge source disappeared after upsert: {source_id}"))
    })
}

pub fn update_knowledge_source_state(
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
        params![source_id, status.trim(), last_indexed_at, unix_timestamp_ms() as i64],
    )?;
    Ok(())
}

pub fn delete_knowledge_source(id: &str) -> Result<()> {
    db::with_tx(|tx| {
        tx.execute(
            "DELETE FROM ai_knowledge_chunks WHERE source_id = ?1",
            params![id],
        )?;
        tx.execute(
            "DELETE FROM ai_knowledge_documents WHERE source_id = ?1",
            params![id],
        )?;
        tx.execute(
            "DELETE FROM ai_ingestion_jobs WHERE source_id = ?1",
            params![id],
        )?;
        tx.execute(
            "DELETE FROM ai_knowledge_sources WHERE source_id = ?1",
            params![id],
        )?;
        Ok(())
    })
}

pub fn get_ingestion_job(job_id: &str) -> Result<Option<IngestionJobDto>> {
    db::query_optional(
        "SELECT job_id, source_id, status, step, message, processed_documents, processed_chunks,
                created_at, updated_at
         FROM ai_ingestion_jobs
         WHERE job_id = ?1",
        params![job_id],
        map_ingestion_job_row,
    )
}

pub fn list_recoverable_ingestion_jobs() -> Result<Vec<IngestionJobDto>> {
    db::query_list(
        "SELECT job_id, source_id, status, step, message, processed_documents, processed_chunks,
                created_at, updated_at
         FROM ai_ingestion_jobs
         WHERE status IN ('pending', 'running')
         ORDER BY created_at ASC",
        [],
        map_ingestion_job_row,
    )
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
            db_enum_text(job.status)?,
            job.step,
            job.message,
            job.processed_documents,
            job.processed_chunks,
            job.created_at,
            job.updated_at
        ],
    )?;
    Ok(())
}

pub fn replace_source_documents(
    source_id: &str,
    documents: &[KnowledgeDocumentRecord],
) -> Result<()> {
    let now = unix_timestamp_ms() as i64;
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
            tx.execute(
                "INSERT INTO ai_knowledge_documents (
                    document_id, source_id, path, title, body_hash, metadata_json, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                params![
                    document.id,
                    document.source_id,
                    document.path,
                    document.title,
                    document.body_hash,
                    json_string(&document.metadata)?,
                    now
                ],
            )?;
            for chunk in &document.chunks {
                tx.execute(
                    "INSERT INTO ai_knowledge_chunks (
                        chunk_id, document_id, source_id, chunk_index, title, content, metadata_json,
                        created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
                    params![
                        chunk.id,
                        chunk.document_id,
                        chunk.source_id,
                        chunk.chunk_index,
                        chunk.title,
                        chunk.content,
                        json_string(&chunk.metadata)?,
                        now
                    ],
                )?;
            }
        }
        Ok(())
    })
}

pub fn list_source_documents(source_id: &str) -> Result<Vec<KnowledgeDocumentRecord>> {
    let documents = db::query_list(
        "SELECT document_id, source_id, path, title, body_hash, metadata_json
         FROM ai_knowledge_documents
         WHERE source_id = ?1
         ORDER BY updated_at DESC, title ASC",
        params![source_id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                parse_json_value::<Value>(&row.get::<_, String>(5)?)?,
            ))
        },
    )?;

    let chunks = db::query_list(
        "SELECT chunk_id, document_id, source_id, chunk_index, title, content, metadata_json
         FROM ai_knowledge_chunks
         WHERE source_id = ?1
         ORDER BY document_id ASC, chunk_index ASC",
        params![source_id],
        |row| {
            Ok(KnowledgeChunkRecord {
                id: row.get(0)?,
                document_id: row.get(1)?,
                source_id: row.get(2)?,
                chunk_index: row.get(3)?,
                title: row.get(4)?,
                content: row.get(5)?,
                metadata: parse_json_value(&row.get::<_, String>(6)?)?,
            })
        },
    )?;

    let mut by_document = std::collections::HashMap::<String, Vec<KnowledgeChunkRecord>>::new();
    for chunk in chunks {
        by_document
            .entry(chunk.document_id.clone())
            .or_default()
            .push(chunk);
    }

    Ok(documents
        .into_iter()
        .map(
            |(id, source_id, path, title, body_hash, metadata)| KnowledgeDocumentRecord {
                id: id.clone(),
                source_id,
                path,
                title,
                body_hash,
                metadata,
                chunks: by_document.remove(&id).unwrap_or_default(),
            },
        )
        .collect())
}

pub fn search_knowledge(query: &str, limit: usize) -> Result<Vec<KnowledgeSearchHitDto>> {
    let normalized_query = query.trim().to_lowercase();
    if normalized_query.is_empty() {
        return Ok(Vec::new());
    }

    let like = format!("%{normalized_query}%");
    let tokens = normalized_query
        .split_whitespace()
        .filter(|item| !item.is_empty())
        .collect::<Vec<_>>();
    let rows = db::query_list(
        "SELECT c.source_id, c.document_id, c.chunk_id, c.title, c.content, c.metadata_json,
                d.path, d.title
         FROM ai_knowledge_chunks c
         INNER JOIN ai_knowledge_documents d ON d.document_id = c.document_id
         INNER JOIN ai_knowledge_sources s ON s.source_id = c.source_id
         WHERE s.enabled = 1
           AND (LOWER(c.title) LIKE ?1 OR LOWER(c.content) LIKE ?1 OR LOWER(d.title) LIKE ?1)
         ORDER BY d.updated_at DESC, c.chunk_index ASC
         LIMIT ?2",
        params![like, limit as i64 * 6],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                parse_json_value::<Value>(&row.get::<_, String>(5)?)?,
                row.get::<_, String>(6)?,
                row.get::<_, String>(7)?,
            ))
        },
    )?;

    let mut scored = rows
        .into_iter()
        .map(
            |(source_id, document_id, chunk_id, title, content, metadata, path, document_title)| {
                let lower_title = title.to_lowercase();
                let lower_document_title = document_title.to_lowercase();
                let haystack = format!(
                    "{}\n{}\n{}",
                    lower_title,
                    lower_document_title,
                    content.to_lowercase()
                );
                let mut score = 0.0_f64;
                for token in &tokens {
                    if haystack.contains(token) {
                        score += 1.0;
                    }
                    if lower_title.contains(token) || lower_document_title.contains(token) {
                        score += 0.5;
                    }
                }
                KnowledgeSearchHitDto {
                    source_id,
                    document_id,
                    chunk_id,
                    title: if document_title.trim().is_empty() {
                        title
                    } else {
                        document_title
                    },
                    snippet: build_snippet(&content, &normalized_query),
                    score,
                    citation: merge_citation(metadata, path),
                }
            },
        )
        .collect::<Vec<_>>();

    scored.sort_by(|left, right| {
        right
            .score
            .partial_cmp(&left.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    scored.truncate(limit);
    Ok(scored)
}

pub fn list_chat_threads() -> Result<Vec<ChatThreadDto>> {
    db::query_list(
        "SELECT thread_id, title, created_at, updated_at
         FROM ai_chat_threads
         ORDER BY updated_at DESC, created_at DESC",
        [],
        map_chat_thread_row,
    )
}

pub fn get_chat_thread(thread_id: &str) -> Result<Option<ChatThreadDto>> {
    db::query_optional(
        "SELECT thread_id, title, created_at, updated_at
         FROM ai_chat_threads
         WHERE thread_id = ?1",
        params![thread_id],
        map_chat_thread_row,
    )
}

pub fn upsert_chat_thread(thread: &ChatThreadDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_chat_threads (thread_id, title, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(thread_id) DO UPDATE SET
            title = excluded.title,
            updated_at = excluded.updated_at",
        params![thread.id, thread.title, thread.created_at, thread.updated_at],
    )?;
    Ok(())
}

pub fn touch_chat_thread(thread_id: &str, title: Option<&str>) -> Result<()> {
    let now = unix_timestamp_ms() as i64;
    db::execute(
        "UPDATE ai_chat_threads
         SET title = COALESCE(?2, title), updated_at = ?3
         WHERE thread_id = ?1",
        params![thread_id, title, now],
    )?;
    Ok(())
}

pub fn list_thread_messages(thread_id: &str) -> Result<Vec<ChatMessageDto>> {
    db::query_list(
        "SELECT message_id, thread_id, run_id, role, content, status, context_json, created_at
         FROM ai_chat_messages
         WHERE thread_id = ?1
         ORDER BY created_at ASC",
        params![thread_id],
        map_chat_message_row,
    )
}

pub fn get_chat_message(message_id: &str) -> Result<Option<ChatMessageDto>> {
    db::query_optional(
        "SELECT message_id, thread_id, run_id, role, content, status, context_json, created_at
         FROM ai_chat_messages
         WHERE message_id = ?1",
        params![message_id],
        map_chat_message_row,
    )
}

pub fn upsert_chat_message(message: &ChatMessageDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_chat_messages (
            message_id, thread_id, run_id, role, content, status, context_json, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(message_id) DO UPDATE SET
            run_id = excluded.run_id,
            role = excluded.role,
            content = excluded.content,
            status = excluded.status,
            context_json = excluded.context_json",
        params![
            message.id,
            message.thread_id,
            message.run_id,
            message.role,
            message.content,
            message.status,
            json_string(&message.context)?,
            message.created_at
        ],
    )?;
    touch_chat_thread(&message.thread_id, None)?;
    Ok(())
}

pub fn list_thread_runs(thread_id: &str) -> Result<Vec<AgentRunDto>> {
    db::query_list(
        "SELECT run_id, thread_id, status, question, answer, error, page_context_json,
                chat_options_json, created_at, updated_at
         FROM ai_agent_runs
         WHERE thread_id = ?1
         ORDER BY created_at DESC",
        params![thread_id],
        map_agent_run_row,
    )
}

pub fn list_recoverable_runs() -> Result<Vec<AgentRunDto>> {
    db::query_list(
        "SELECT run_id, thread_id, status, question, answer, error, page_context_json,
                chat_options_json, created_at, updated_at
         FROM ai_agent_runs
         WHERE status IN ('pending', 'running')
         ORDER BY created_at ASC",
        [],
        map_agent_run_row,
    )
}

pub fn get_agent_run(run_id: &str) -> Result<Option<AgentRunDto>> {
    db::query_optional(
        "SELECT run_id, thread_id, status, question, answer, error, page_context_json,
                chat_options_json, created_at, updated_at
         FROM ai_agent_runs
         WHERE run_id = ?1",
        params![run_id],
        map_agent_run_row,
    )
}

pub fn upsert_agent_run(run: &AgentRunDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_agent_runs (
            run_id, thread_id, status, question, answer, error, page_context_json,
            chat_options_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(run_id) DO UPDATE SET
            status = excluded.status,
            question = excluded.question,
            answer = excluded.answer,
            error = excluded.error,
            page_context_json = excluded.page_context_json,
            chat_options_json = excluded.chat_options_json,
            updated_at = excluded.updated_at",
        params![
            run.id,
            run.thread_id,
            db_enum_text(run.status)?,
            run.question,
            run.answer,
            run.error,
            json_string(&run.page_context)?,
            json_string(&run.chat_options)?,
            run.created_at,
            run.updated_at
        ],
    )?;
    touch_chat_thread(&run.thread_id, None)?;
    Ok(())
}

pub fn list_agent_steps(run_id: &str) -> Result<Vec<AgentStepDto>> {
    db::query_list(
        "SELECT step_id, run_id, step_order, step_type, title, status, detail, input_json,
                output_json, started_at, updated_at, finished_at
         FROM ai_agent_steps
         WHERE run_id = ?1
         ORDER BY step_order ASC, started_at ASC",
        params![run_id],
        map_agent_step_row,
    )
}

pub fn get_agent_step(step_id: &str) -> Result<Option<AgentStepDto>> {
    db::query_optional(
        "SELECT step_id, run_id, step_order, step_type, title, status, detail, input_json,
                output_json, started_at, updated_at, finished_at
         FROM ai_agent_steps
         WHERE step_id = ?1",
        params![step_id],
        map_agent_step_row,
    )
}

pub fn upsert_agent_step(step: &AgentStepDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_agent_steps (
            step_id, run_id, step_order, step_type, title, status, detail, input_json,
            output_json, started_at, updated_at, finished_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(step_id) DO UPDATE SET
            step_order = excluded.step_order,
            step_type = excluded.step_type,
            title = excluded.title,
            status = excluded.status,
            detail = excluded.detail,
            input_json = excluded.input_json,
            output_json = excluded.output_json,
            updated_at = excluded.updated_at,
            finished_at = excluded.finished_at",
        params![
            step.id,
            step.run_id,
            step.step_order,
            step.step_type,
            step.title,
            db_enum_text(step.status)?,
            step.detail,
            json_string(&step.input)?,
            json_string(&step.output)?,
            step.started_at,
            step.updated_at,
            step.finished_at
        ],
    )?;
    Ok(())
}

pub fn list_tool_call_records(run_id: &str) -> Result<Vec<ToolCallRecordDto>> {
    db::query_list(
        "SELECT record_id, run_id, step_id, tool_name, status, input_json, output_json, created_at, updated_at
         FROM ai_tool_call_records
         WHERE run_id = ?1
         ORDER BY created_at ASC",
        params![run_id],
        map_tool_call_record_row,
    )
}

pub fn upsert_tool_call_record(record: &ToolCallRecordDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_tool_call_records (
            record_id, run_id, step_id, tool_name, status, input_json, output_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(record_id) DO UPDATE SET
            tool_name = excluded.tool_name,
            status = excluded.status,
            input_json = excluded.input_json,
            output_json = excluded.output_json,
            updated_at = excluded.updated_at",
        params![
            record.id,
            record.run_id,
            record.step_id,
            record.tool_name,
            record.status,
            json_string(&record.input)?,
            json_string(&record.output)?,
            record.created_at,
            record.updated_at
        ],
    )?;
    Ok(())
}

pub fn get_thread_detail(thread_id: &str) -> Result<Option<ThreadDetailDto>> {
    let thread = match get_chat_thread(thread_id)? {
        Some(thread) => thread,
        None => return Ok(None),
    };
    let messages = list_thread_messages(thread_id)?;
    let runs = list_thread_runs(thread_id)?;
    Ok(Some(ThreadDetailDto {
        thread,
        messages,
        runs,
    }))
}

pub fn get_execution_policy() -> Result<ExecutionPolicyDto> {
    let existing = db::query_optional(
        "SELECT local_enabled, remote_enabled, allowed_local_roots_json, env_allowlist_json,
                default_timeout_ms, max_parallelism, max_output_bytes, updated_at
         FROM ai_execution_policy
         WHERE policy_id = 1",
        [],
        |row| {
            Ok(ExecutionPolicyDto {
                local_enabled: row.get::<_, i64>(0)? != 0,
                remote_enabled: row.get::<_, i64>(1)? != 0,
                allowed_local_roots: parse_json_value(&row.get::<_, String>(2)?)?,
                env_allowlist: parse_json_value(&row.get::<_, String>(3)?)?,
                default_timeout_ms: row.get::<_, i64>(4)? as u64,
                max_parallelism: row.get::<_, i64>(5)? as u32,
                max_output_bytes: row.get::<_, i64>(6)? as u64,
                updated_at: row.get(7)?,
            })
        },
    )?;
    match existing {
        Some(policy) => Ok(policy),
        None => {
            let policy = default_execution_policy();
            set_execution_policy(ExecutionPolicyInputDto {
                local_enabled: policy.local_enabled,
                remote_enabled: policy.remote_enabled,
                allowed_local_roots: policy.allowed_local_roots.clone(),
                env_allowlist: policy.env_allowlist.clone(),
                default_timeout_ms: policy.default_timeout_ms,
                max_parallelism: policy.max_parallelism,
                max_output_bytes: policy.max_output_bytes,
            })?;
            get_execution_policy()
        }
    }
}

pub fn set_execution_policy(input: ExecutionPolicyInputDto) -> Result<ExecutionPolicyDto> {
    let now = unix_timestamp_ms() as i64;
    let allowed_roots = normalize_allowed_roots(input.allowed_local_roots);
    let env_allowlist = normalize_env_allowlist(input.env_allowlist);
    db::execute(
        "INSERT INTO ai_execution_policy (
            policy_id, local_enabled, remote_enabled, allowed_local_roots_json, env_allowlist_json,
            default_timeout_ms, max_parallelism, max_output_bytes, updated_at
         ) VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(policy_id) DO UPDATE SET
            local_enabled = excluded.local_enabled,
            remote_enabled = excluded.remote_enabled,
            allowed_local_roots_json = excluded.allowed_local_roots_json,
            env_allowlist_json = excluded.env_allowlist_json,
            default_timeout_ms = excluded.default_timeout_ms,
            max_parallelism = excluded.max_parallelism,
            max_output_bytes = excluded.max_output_bytes,
            updated_at = excluded.updated_at",
        params![
            bool_to_int(input.local_enabled),
            bool_to_int(input.remote_enabled),
            json_string(&allowed_roots)?,
            json_string(&env_allowlist)?,
            normalize_timeout(input.default_timeout_ms),
            normalize_parallelism(input.max_parallelism),
            normalize_output_bytes(input.max_output_bytes),
            now
        ],
    )?;
    get_execution_policy()
}

pub fn new_chat_thread(title: impl Into<String>) -> ChatThreadDto {
    let now = unix_timestamp_ms() as i64;
    ChatThreadDto {
        id: generate_id(),
        title: title.into(),
        created_at: now,
        updated_at: now,
    }
}

pub fn new_chat_message(
    thread_id: impl Into<String>,
    run_id: Option<String>,
    role: impl Into<String>,
    content: impl Into<String>,
    status: impl Into<String>,
    context: Value,
) -> ChatMessageDto {
    ChatMessageDto {
        id: generate_id(),
        thread_id: thread_id.into(),
        run_id,
        role: role.into(),
        content: content.into(),
        status: status.into(),
        context,
        created_at: unix_timestamp_ms() as i64,
    }
}

pub fn new_agent_run(
    thread_id: impl Into<String>,
    question: impl Into<String>,
    page_context: Value,
    chat_options: ChatOptionsDto,
) -> AgentRunDto {
    let now = unix_timestamp_ms() as i64;
    AgentRunDto {
        id: generate_id(),
        thread_id: thread_id.into(),
        status: AgentRunStatus::Pending,
        question: question.into(),
        answer: String::new(),
        error: String::new(),
        page_context,
        chat_options,
        created_at: now,
        updated_at: now,
    }
}

pub fn new_agent_step(
    run_id: impl Into<String>,
    step_order: i64,
    step_type: impl Into<String>,
    title: impl Into<String>,
) -> AgentStepDto {
    let now = unix_timestamp_ms() as i64;
    AgentStepDto {
        id: generate_id(),
        run_id: run_id.into(),
        step_order,
        step_type: step_type.into(),
        title: title.into(),
        status: AgentStepStatus::Pending,
        detail: String::new(),
        input: Value::Null,
        output: Value::Null,
        started_at: now,
        updated_at: now,
        finished_at: None,
    }
}

pub fn new_tool_call_record(
    run_id: impl Into<String>,
    step_id: impl Into<String>,
    tool_name: impl Into<String>,
    input: Value,
) -> ToolCallRecordDto {
    let now = unix_timestamp_ms() as i64;
    ToolCallRecordDto {
        id: generate_id(),
        run_id: run_id.into(),
        step_id: step_id.into(),
        tool_name: tool_name.into(),
        status: "running".to_string(),
        input,
        output: Value::Null,
        created_at: now,
        updated_at: now,
    }
}

pub fn new_ingestion_job(source_id: impl Into<String>) -> IngestionJobDto {
    let now = unix_timestamp_ms() as i64;
    IngestionJobDto {
        id: generate_id(),
        source_id: source_id.into(),
        status: KnowledgeJobStatus::Pending,
        step: "discover".to_string(),
        message: String::new(),
        processed_documents: 0,
        processed_chunks: 0,
        created_at: now,
        updated_at: now,
    }
}

fn map_ingestion_job_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<IngestionJobDto> {
    Ok(IngestionJobDto {
        id: row.get(0)?,
        source_id: row.get(1)?,
        status: parse_db_enum::<KnowledgeJobStatus>(&row.get::<_, String>(2)?)?,
        step: row.get(3)?,
        message: row.get(4)?,
        processed_documents: row.get(5)?,
        processed_chunks: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn map_chat_thread_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChatThreadDto> {
    Ok(ChatThreadDto {
        id: row.get(0)?,
        title: row.get(1)?,
        created_at: row.get(2)?,
        updated_at: row.get(3)?,
    })
}

fn map_chat_message_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChatMessageDto> {
    Ok(ChatMessageDto {
        id: row.get(0)?,
        thread_id: row.get(1)?,
        run_id: row.get(2)?,
        role: row.get(3)?,
        content: row.get(4)?,
        status: row.get(5)?,
        context: parse_json_value(&row.get::<_, String>(6)?)?,
        created_at: row.get(7)?,
    })
}

fn map_agent_run_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AgentRunDto> {
    Ok(AgentRunDto {
        id: row.get(0)?,
        thread_id: row.get(1)?,
        status: parse_db_enum::<AgentRunStatus>(&row.get::<_, String>(2)?)?,
        question: row.get(3)?,
        answer: row.get(4)?,
        error: row.get(5)?,
        page_context: parse_json_value(&row.get::<_, String>(6)?)?,
        chat_options: parse_json_value(&row.get::<_, String>(7)?)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn map_agent_step_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AgentStepDto> {
    Ok(AgentStepDto {
        id: row.get(0)?,
        run_id: row.get(1)?,
        step_order: row.get(2)?,
        step_type: row.get(3)?,
        title: row.get(4)?,
        status: parse_db_enum::<AgentStepStatus>(&row.get::<_, String>(5)?)?,
        detail: row.get(6)?,
        input: parse_json_value(&row.get::<_, String>(7)?)?,
        output: parse_json_value(&row.get::<_, String>(8)?)?,
        started_at: row.get(9)?,
        updated_at: row.get(10)?,
        finished_at: row.get(11)?,
    })
}

fn map_tool_call_record_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ToolCallRecordDto> {
    Ok(ToolCallRecordDto {
        id: row.get(0)?,
        run_id: row.get(1)?,
        step_id: row.get(2)?,
        tool_name: row.get(3)?,
        status: row.get(4)?,
        input: parse_json_value(&row.get::<_, String>(5)?)?,
        output: parse_json_value(&row.get::<_, String>(6)?)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn normalize_id(input: Option<String>) -> String {
    input
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(generate_id)
}

fn normalize_url(value: &str) -> String {
    value.trim().trim_end_matches('/').to_string()
}

fn bool_to_int(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

fn normalize_timeout(value: u64) -> i64 {
    value.clamp(1_000, 300_000) as i64
}

fn normalize_retries(value: u32) -> i64 {
    value.clamp(0, 8) as i64
}

fn normalize_parallelism(value: u32) -> i64 {
    value.clamp(1, 8) as i64
}

fn normalize_output_bytes(value: u64) -> i64 {
    value.clamp(16 * 1024, 4 * 1024 * 1024) as i64
}

fn normalize_allowed_roots(values: Vec<String>) -> Vec<String> {
    let mut results = values
        .into_iter()
        .filter_map(|value| canonicalize_existing_like_path(&value))
        .collect::<Vec<_>>();
    if results.is_empty() {
        results = default_allowed_roots();
    }
    results.sort();
    results.dedup();
    results
}

fn normalize_env_allowlist(values: Vec<String>) -> Vec<String> {
    let mut results = values
        .into_iter()
        .map(|value| value.trim().to_ascii_uppercase())
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>();
    if results.is_empty() {
        results = vec![
            "HOME".into(),
            "PATH".into(),
            "PATHEXT".into(),
            "SYSTEMROOT".into(),
            "WINDIR".into(),
            "COMSPEC".into(),
            "USERPROFILE".into(),
            "TMP".into(),
            "TEMP".into(),
        ];
    }
    results.sort();
    results.dedup();
    results
}

fn default_allowed_roots() -> Vec<String> {
    let mut roots = Vec::new();
    if let Ok(current_dir) = std::env::current_dir() {
        if let Some(value) = canonicalize_or_string(&current_dir) {
            roots.push(value);
        }
    }
    let host_paths = resolve_host_paths();
    for path in [
        host_paths.data_dir,
        host_paths.downloads_dir,
        host_paths.cache_dir,
    ] {
        if let Some(value) = canonicalize_or_string(&path) {
            roots.push(value);
        }
    }
    roots.sort();
    roots.dedup();
    roots
}

fn default_execution_policy() -> ExecutionPolicyDto {
    ExecutionPolicyDto {
        local_enabled: true,
        remote_enabled: true,
        allowed_local_roots: default_allowed_roots(),
        env_allowlist: vec![
            "HOME".into(),
            "PATH".into(),
            "PATHEXT".into(),
            "SYSTEMROOT".into(),
            "WINDIR".into(),
            "COMSPEC".into(),
            "USERPROFILE".into(),
            "TMP".into(),
            "TEMP".into(),
        ],
        default_timeout_ms: 60_000,
        max_parallelism: 2,
        max_output_bytes: 512 * 1024,
        updated_at: unix_timestamp_ms() as i64,
    }
}

fn merge_citation(mut metadata: Value, path: String) -> Value {
    let path = path.trim().to_string();
    if let Some(object) = metadata.as_object_mut() {
        object
            .entry("path".to_string())
            .or_insert_with(|| Value::String(path.clone()));
        return metadata;
    }
    json!({ "path": path, "metadata": metadata })
}

fn build_snippet(content: &str, query: &str) -> String {
    let lower = content.to_lowercase();
    if let Some(index) = lower.find(query) {
        let start = index.saturating_sub(120);
        let end = (index + query.len() + 160).min(content.len());
        return content[start..end].trim().replace('\n', " ");
    }
    content
        .chars()
        .take(280)
        .collect::<String>()
        .trim()
        .replace('\n', " ")
}

fn canonicalize_existing_like_path(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }
    canonicalize_or_string(PathBuf::from(trimmed))
}

fn canonicalize_or_string(path: impl Into<PathBuf>) -> Option<String> {
    let path = path.into();
    let normalized = std::fs::canonicalize(&path).unwrap_or(path);
    let text = normalized.to_string_lossy().trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

fn parse_json_value<T: DeserializeOwned>(raw: &str) -> rusqlite::Result<T> {
    serde_json::from_str::<T>(raw).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, Type::Text, Box::new(error))
    })
}

fn parse_db_enum<T: DeserializeOwned>(raw: &str) -> rusqlite::Result<T> {
    serde_json::from_value::<T>(Value::String(raw.to_string())).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(0, Type::Text, Box::new(error))
    })
}

fn db_enum_text<T: Serialize>(value: T) -> Result<String> {
    serde_json::to_value(value)
        .map_err(|error| AppError::Serialization(format!("Serialize AI enum failed: {error}")))?
        .as_str()
        .map(ToOwned::to_owned)
        .ok_or_else(|| AppError::Serialization("Serialize AI enum did not produce string"))
}

fn json_string<T: Serialize>(value: &T) -> Result<String> {
    serde_json::to_string(value)
        .map_err(|error| AppError::Serialization(format!("Serialize AI json failed: {error}")))
}
