use rusqlite::OptionalExtension;
use serde_json::{json, Value};

use crate::ai::secrets;
use crate::db;
use crate::errors::{AppError, Result};

const AI_SCHEMA_VERSION: i64 = 4;
const AI_SCHEMA_VERSION_KEY: &str = "aiSchemaVersion";

const DROP_AI_SCHEMA_SQL: &str = r#"
DROP INDEX IF EXISTS idx_ai_provider_profiles_updated_at;
DROP INDEX IF EXISTS idx_ai_vector_store_profiles_updated_at;
DROP INDEX IF EXISTS idx_ai_knowledge_sources_updated_at;
DROP INDEX IF EXISTS idx_ai_ingestion_jobs_source_updated;
DROP INDEX IF EXISTS idx_ai_knowledge_documents_source_updated;
DROP INDEX IF EXISTS idx_ai_knowledge_chunks_source_document;
DROP INDEX IF EXISTS idx_ai_chat_threads_updated_at;
DROP INDEX IF EXISTS idx_ai_chat_messages_thread_created;
DROP INDEX IF EXISTS idx_ai_agent_runs_thread_created;
DROP INDEX IF EXISTS idx_ai_provider_thread_sessions_updated_at;
DROP INDEX IF EXISTS idx_ai_agent_steps_run_order;
DROP INDEX IF EXISTS idx_ai_tool_calls_run_created;
DROP INDEX IF EXISTS idx_ai_run_events_run_seq;

DROP TABLE IF EXISTS ai_run_events;
DROP TABLE IF EXISTS ai_tool_call_records;
DROP TABLE IF EXISTS ai_agent_steps;
DROP TABLE IF EXISTS ai_provider_thread_sessions;
DROP TABLE IF EXISTS ai_chat_messages;
DROP TABLE IF EXISTS ai_agent_runs;
DROP TABLE IF EXISTS ai_chat_threads;
DROP TABLE IF EXISTS ai_knowledge_chunks;
DROP TABLE IF EXISTS ai_knowledge_documents;
DROP TABLE IF EXISTS ai_ingestion_jobs;
DROP TABLE IF EXISTS ai_knowledge_sources;
DROP TABLE IF EXISTS ai_vector_store_profiles;
DROP TABLE IF EXISTS ai_provider_health;
DROP TABLE IF EXISTS ai_provider_profiles;
DROP TABLE IF EXISTS ai_routes;
DROP TABLE IF EXISTS ai_execution_policy;
"#;

const CREATE_AI_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS ai_provider_profiles (
  profile_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('codex', 'claudeCode', 'local')),
  base_url TEXT NOT NULL DEFAULT '',
  default_model TEXT NOT NULL DEFAULT '',
  default_embedding_model TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  secret_ref TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_provider_health (
  profile_id TEXT PRIMARY KEY REFERENCES ai_provider_profiles(profile_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('unknown', 'healthy', 'degraded', 'unhealthy', 'circuitOpen')),
  last_error TEXT NOT NULL DEFAULT '',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  circuit_open_until INTEGER NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_vector_store_profiles (
  profile_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('qdrant')),
  base_url TEXT NOT NULL DEFAULT '',
  collection_name TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  max_retries INTEGER NOT NULL DEFAULT 2,
  secret_ref TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_sources (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('localPath', 'remotePath', 'scripts', 'tasks', 'connections')),
  location TEXT NOT NULL DEFAULT '',
  connection_id TEXT NULL REFERENCES connection_nodes(id) ON DELETE SET NULL,
  session_id TEXT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'idle',
  config_json TEXT NOT NULL DEFAULT '{}',
  last_indexed_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_ingestion_jobs (
  job_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'indexed', 'degraded', 'failed', 'canceled')),
  step TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  processed_documents INTEGER NOT NULL DEFAULT 0,
  processed_chunks INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
  document_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  path TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  body_hash TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  chunk_id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES ai_knowledge_documents(document_id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES ai_knowledge_sources(source_id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_chat_threads (
  thread_id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_agent_runs (
  run_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES ai_chat_threads(thread_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'canceled')),
  question TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  page_context_json TEXT NOT NULL DEFAULT '{}',
  provider_id TEXT NULL,
  provider_kind TEXT NULL CHECK (provider_kind IS NULL OR provider_kind IN ('codex', 'claudeCode', 'local')),
  model_snapshot TEXT NOT NULL DEFAULT '',
  reasoning_snapshot TEXT NOT NULL DEFAULT '',
  task_hint TEXT NOT NULL DEFAULT 'general' CHECK (task_hint IN ('code', 'general')),
  runtime_metadata_json TEXT NOT NULL DEFAULT '{}',
  codex_session_id TEXT NULL,
  session_resumed INTEGER NOT NULL DEFAULT 0 CHECK (session_resumed IN (0, 1)),
  workspace_root TEXT NOT NULL DEFAULT '',
  mcp_bridge_state TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_provider_thread_sessions (
  thread_id TEXT NOT NULL REFERENCES ai_chat_threads(thread_id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES ai_provider_profiles(profile_id) ON DELETE CASCADE,
  provider_kind TEXT NOT NULL CHECK (provider_kind IN ('codex', 'claudeCode', 'local')),
  session_id TEXT NOT NULL,
  workspace_root TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (thread_id, provider_id)
);

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  message_id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES ai_chat_threads(thread_id) ON DELETE CASCADE,
  run_id TEXT NULL REFERENCES ai_agent_runs(run_id) ON DELETE SET NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done',
  context_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_agent_steps (
  step_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES ai_agent_runs(run_id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL DEFAULT 0,
  step_type TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'canceled')),
  detail TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  finished_at INTEGER NULL
);

CREATE TABLE IF NOT EXISTS ai_tool_call_records (
  record_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES ai_agent_runs(run_id) ON DELETE CASCADE,
  step_id TEXT NOT NULL REFERENCES ai_agent_steps(step_id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  output_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_run_events (
  run_event_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES ai_agent_runs(run_id) ON DELETE CASCADE,
  seq INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_provider_profiles_updated_at
  ON ai_provider_profiles(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_vector_store_profiles_updated_at
  ON ai_vector_store_profiles(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_sources_updated_at
  ON ai_knowledge_sources(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_ingestion_jobs_source_updated
  ON ai_ingestion_jobs(source_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_documents_source_updated
  ON ai_knowledge_documents(source_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_knowledge_chunks_source_document
  ON ai_knowledge_chunks(source_id, document_id, chunk_index ASC);
CREATE INDEX IF NOT EXISTS idx_ai_chat_threads_updated_at
  ON ai_chat_threads(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_thread_created
  ON ai_chat_messages(thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_thread_created
  ON ai_agent_runs(thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_provider_thread_sessions_updated_at
  ON ai_provider_thread_sessions(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_agent_steps_run_order
  ON ai_agent_steps(run_id, step_order ASC);
CREATE INDEX IF NOT EXISTS idx_ai_tool_calls_run_created
  ON ai_tool_call_records(run_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_run_events_run_seq
  ON ai_run_events(run_id, seq ASC, created_at ASC);
"#;

pub fn ensure_ai_schema_v4() -> Result<()> {
    let conn = db::instance()?.lock()?;
    let tx = conn.unchecked_transaction().map_err(|error| {
        AppError::Database(format!("Begin AI schema transaction failed: {error}"))
    })?;
    ensure_ai_schema_v4_tx(tx)
}

fn ensure_ai_schema_v4_tx(tx: rusqlite::Transaction<'_>) -> Result<()> {
    if current_schema_version(&tx)? == Some(AI_SCHEMA_VERSION) {
        return tx.commit().map_err(|error| {
            AppError::Database(format!("Commit AI schema transaction failed: {error}"))
        });
    }

    cleanup_ai_secret_refs(&tx);
    tx.execute_batch("PRAGMA foreign_keys = OFF;")
        .map_err(|error| AppError::Database(format!("Disable AI foreign keys failed: {error}")))?;
    tx.execute_batch(DROP_AI_SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Drop AI schema failed: {error}")))?;
    tx.execute_batch(CREATE_AI_SCHEMA_SQL)
        .map_err(|error| AppError::Database(format!("Create AI schema failed: {error}")))?;
    store_schema_version(&tx, AI_SCHEMA_VERSION)?;
    tx.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|error| AppError::Database(format!("Enable AI foreign keys failed: {error}")))?;
    tx.commit().map_err(|error| {
        AppError::Database(format!("Commit AI schema transaction failed: {error}"))
    })
}

fn current_schema_version(tx: &rusqlite::Transaction<'_>) -> Result<Option<i64>> {
    let raw = tx
        .query_row(
            "SELECT config_json FROM app_config WHERE config_id = 1",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| AppError::Database(format!("Read app_config failed: {error}")))?;

    Ok(raw
        .map(|payload| {
            serde_json::from_str::<Value>(&payload).map_err(|error| {
                AppError::Database(format!("Decode app_config JSON failed: {error}"))
            })
        })
        .transpose()?
        .and_then(|value| value[AI_SCHEMA_VERSION_KEY].as_i64()))
}

fn store_schema_version(tx: &rusqlite::Transaction<'_>, version: i64) -> Result<()> {
    let current = tx
        .query_row(
            "SELECT config_json FROM app_config WHERE config_id = 1",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| {
            AppError::Database(format!("Read app_config for AI schema failed: {error}"))
        })?;

    let mut value = current
        .map(|raw| {
            serde_json::from_str::<Value>(&raw).map_err(|error| {
                AppError::Database(format!("Decode app_config JSON failed: {error}"))
            })
        })
        .transpose()?
        .unwrap_or_else(|| json!({}));

    if !value.is_object() {
        value = json!({});
    }
    value[AI_SCHEMA_VERSION_KEY] = json!(version);
    let raw = serde_json::to_string(&value).map_err(|error| {
        AppError::Serialization(format!("Encode app_config JSON failed: {error}"))
    })?;
    let now = crate::utils::unix_timestamp_ms() as i64;

    tx.execute(
        "INSERT INTO app_config (config_id, config_json, updated_at)
         VALUES (1, ?1, ?2)
         ON CONFLICT(config_id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at",
        rusqlite::params![raw, now],
    )
    .map_err(|error| AppError::Database(format!("Persist AI schema version failed: {error}")))?;
    Ok(())
}

fn cleanup_ai_secret_refs(tx: &rusqlite::Transaction<'_>) {
    for table in ["ai_provider_profiles", "ai_vector_store_profiles"] {
        let refs = match read_secret_refs(tx, table) {
            Ok(values) => values,
            Err(error) => {
                log::warn!("Read AI secret refs from {table} failed: {error}");
                continue;
            }
        };
        for secret_ref in refs {
            if let Err(error) = secrets::delete_secret(&secret_ref) {
                log::warn!("Delete AI secret ref {} failed: {}", secret_ref, error);
            }
        }
    }
}

fn read_secret_refs(tx: &rusqlite::Transaction<'_>, table: &str) -> Result<Vec<String>> {
    let mut statement = tx
        .prepare(&format!(
            "SELECT secret_ref FROM {table} WHERE trim(secret_ref) <> ''"
        ))
        .map_err(|error| {
            AppError::Database(format!("Prepare {table} secret refs failed: {error}"))
        })?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| {
            AppError::Database(format!("Query {table} secret refs failed: {error}"))
        })?;

    let mut results = Vec::new();
    for row in rows {
        results.push(row.map_err(|error| {
            AppError::Database(format!("Read {table} secret ref row failed: {error}"))
        })?);
    }
    Ok(results)
}
