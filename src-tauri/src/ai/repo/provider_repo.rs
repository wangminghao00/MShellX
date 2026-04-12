use rusqlite::params;

use crate::ai::models::{
    ProviderHealthDto, ProviderHealthStatus, ProviderKind, ProviderProfileDto,
    ProviderProfileInputDto, VectorStoreKind, VectorStoreProfileDto, VectorStoreProfileInputDto,
};
use crate::ai::secrets;
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::{generate_id, unix_timestamp_ms};

use super::{bool_to_int, int_to_bool, value_from_str, value_to_string};

pub fn list_provider_profiles() -> Result<Vec<ProviderProfileDto>> {
    db::query_list(
        "SELECT profile_id, name, kind, base_url, default_model, default_embedding_model,
                enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_provider_profiles
         ORDER BY updated_at DESC, name ASC",
        [],
        map_provider_profile,
    )
}

pub fn get_provider_profile(profile_id: &str) -> Result<Option<ProviderProfileDto>> {
    db::query_optional(
        "SELECT profile_id, name, kind, base_url, default_model, default_embedding_model,
                enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_provider_profiles
         WHERE profile_id = ?1",
        params![profile_id],
        map_provider_profile,
    )
}

pub fn enabled_provider_profiles() -> Result<Vec<ProviderProfileDto>> {
    db::query_list(
        "SELECT profile_id, name, kind, base_url, default_model, default_embedding_model,
                enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_provider_profiles
         WHERE enabled = 1
         ORDER BY updated_at DESC, name ASC",
        [],
        map_provider_profile,
    )
}

pub fn upsert_provider_profile(input: ProviderProfileInputDto) -> Result<ProviderProfileDto> {
    let now = unix_timestamp_ms() as i64;
    let existing = input
        .id
        .as_deref()
        .map(get_provider_profile)
        .transpose()?
        .flatten();
    let profile_id = input.id.unwrap_or_else(generate_id);
    let secret_ref = if input.kind == ProviderKind::Codex {
        String::new()
    } else {
        existing
            .as_ref()
            .map(|item| item.secret_ref.clone())
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| format!("ai-provider:{profile_id}"))
    };

    store_optional_secret(&secret_ref, input.api_key.as_deref())?;

    db::with_tx(|tx| {
        tx.execute(
            "INSERT INTO ai_provider_profiles (
               profile_id, name, kind, base_url, default_model, default_embedding_model,
               enabled, timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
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
                provider_kind_to_db(input.kind),
                input.base_url.trim(),
                input.default_model.trim(),
                input.default_embedding_model.trim(),
                bool_to_int(input.enabled),
                input.timeout_ms as i64,
                input.max_retries as i64,
                secret_ref,
                value_to_string(&input.config, "provider_profile.config")?,
                existing.as_ref().map(|item| item.created_at).unwrap_or(now),
                now,
            ],
        )?;

        if input.enabled {
            tx.execute(
                "UPDATE ai_provider_profiles
                 SET enabled = 0, updated_at = ?1
                 WHERE profile_id <> ?2 AND enabled = 1",
                params![now, profile_id],
            )?;
        }

        Ok(())
    })?;

    upsert_provider_health(ProviderHealthDto {
        profile_id: profile_id.clone(),
        status: ProviderHealthStatus::Unknown,
        last_error: String::new(),
        consecutive_failures: 0,
        circuit_open_until: None,
        updated_at: now,
    })?;

    get_provider_profile(&profile_id)?
        .ok_or_else(|| AppError::Database(format!("Provider profile `{profile_id}` was not saved")))
}

pub fn delete_provider_profile(profile_id: &str) -> Result<()> {
    if let Some(profile) = get_provider_profile(profile_id)? {
        if !profile.secret_ref.trim().is_empty() {
            let _ = secrets::delete_secret(&profile.secret_ref);
        }
    }
    db::execute(
        "DELETE FROM ai_provider_profiles WHERE profile_id = ?1",
        params![profile_id],
    )?;
    db::execute(
        "DELETE FROM ai_provider_health WHERE profile_id = ?1",
        params![profile_id],
    )?;
    Ok(())
}

pub fn list_vector_store_profiles() -> Result<Vec<VectorStoreProfileDto>> {
    db::query_list(
        "SELECT profile_id, name, base_url, collection_name, enabled, timeout_ms,
                max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_vector_store_profiles
         ORDER BY updated_at DESC, name ASC",
        [],
        map_vector_store_profile,
    )
}

pub fn get_vector_store_profile(profile_id: &str) -> Result<Option<VectorStoreProfileDto>> {
    db::query_optional(
        "SELECT profile_id, name, base_url, collection_name, enabled, timeout_ms,
                max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_vector_store_profiles
         WHERE profile_id = ?1",
        params![profile_id],
        map_vector_store_profile,
    )
}

pub fn enabled_vector_store_profile() -> Result<Option<VectorStoreProfileDto>> {
    db::query_optional(
        "SELECT profile_id, name, base_url, collection_name, enabled, timeout_ms,
                max_retries, secret_ref, config_json, created_at, updated_at
         FROM ai_vector_store_profiles
         WHERE enabled = 1
         ORDER BY updated_at DESC, name ASC
         LIMIT 1",
        [],
        map_vector_store_profile,
    )
}

pub fn upsert_vector_store_profile(
    input: VectorStoreProfileInputDto,
) -> Result<VectorStoreProfileDto> {
    let now = unix_timestamp_ms() as i64;
    let existing = input
        .id
        .as_deref()
        .map(get_vector_store_profile)
        .transpose()?
        .flatten();
    let profile_id = input.id.unwrap_or_else(generate_id);
    let secret_ref = existing
        .as_ref()
        .map(|item| item.secret_ref.clone())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("ai-vector-store:{profile_id}"));

    store_optional_secret(&secret_ref, input.api_key.as_deref())?;

    db::execute(
        "INSERT INTO ai_vector_store_profiles (
           profile_id, name, kind, base_url, collection_name, enabled,
           timeout_ms, max_retries, secret_ref, config_json, created_at, updated_at
         ) VALUES (?1, ?2, 'qdrant', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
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
            input.base_url.trim(),
            input.collection_name.trim(),
            bool_to_int(input.enabled),
            input.timeout_ms as i64,
            input.max_retries as i64,
            secret_ref,
            value_to_string(&input.config, "vector_store.config")?,
            existing.as_ref().map(|item| item.created_at).unwrap_or(now),
            now,
        ],
    )?;

    get_vector_store_profile(&profile_id)?.ok_or_else(|| {
        AppError::Database(format!("Vector store profile `{profile_id}` was not saved"))
    })
}

pub fn delete_vector_store_profile(profile_id: &str) -> Result<()> {
    if let Some(profile) = get_vector_store_profile(profile_id)? {
        if !profile.secret_ref.trim().is_empty() {
            let _ = secrets::delete_secret(&profile.secret_ref);
        }
    }
    db::execute(
        "DELETE FROM ai_vector_store_profiles WHERE profile_id = ?1",
        params![profile_id],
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
                status: provider_health_from_db(&row.get::<_, String>(1)?).map_err(to_sql_error)?,
                last_error: row.get(2)?,
                consecutive_failures: row.get::<_, i64>(3)? as u32,
                circuit_open_until: row.get(4)?,
                updated_at: row.get(5)?,
            })
        },
    )
}

pub fn upsert_provider_health(health: ProviderHealthDto) -> Result<()> {
    db::with_tx(|tx| {
        let exists = tx
            .query_optional(
                "SELECT 1 FROM ai_provider_profiles WHERE profile_id = ?1 LIMIT 1",
                params![health.profile_id.as_str()],
                |row| row.get::<_, i64>(0),
            )?
            .is_some();
        if !exists {
            return Ok(());
        }

        tx.execute(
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
                health.profile_id,
                provider_health_to_db(health.status),
                health.last_error,
                health.consecutive_failures as i64,
                health.circuit_open_until,
                health.updated_at,
            ],
        )?;
        Ok(())
    })
}

pub fn mark_provider_success(profile_id: &str) -> Result<()> {
    let now = unix_timestamp_ms() as i64;
    let mut health = get_provider_health(profile_id)?.unwrap_or(ProviderHealthDto {
        profile_id: profile_id.to_string(),
        status: ProviderHealthStatus::Unknown,
        last_error: String::new(),
        consecutive_failures: 0,
        circuit_open_until: None,
        updated_at: now,
    });
    health.status = ProviderHealthStatus::Healthy;
    health.last_error.clear();
    health.consecutive_failures = 0;
    health.circuit_open_until = None;
    health.updated_at = now;
    upsert_provider_health(health)
}

pub fn mark_provider_failure(profile_id: &str, message: &str) -> Result<()> {
    let now = unix_timestamp_ms() as i64;
    let mut health = get_provider_health(profile_id)?.unwrap_or(ProviderHealthDto {
        profile_id: profile_id.to_string(),
        status: ProviderHealthStatus::Unknown,
        last_error: String::new(),
        consecutive_failures: 0,
        circuit_open_until: None,
        updated_at: now,
    });
    health.status = ProviderHealthStatus::Degraded;
    health.last_error = message.to_string();
    health.consecutive_failures = health.consecutive_failures.saturating_add(1);
    health.updated_at = now;
    upsert_provider_health(health)
}

fn store_optional_secret(secret_ref: &str, api_key: Option<&str>) -> Result<()> {
    if secret_ref.trim().is_empty() {
        return Ok(());
    }

    match api_key.map(str::trim) {
        Some("") => {
            let _ = secrets::delete_secret(secret_ref);
        }
        Some(value) => {
            secrets::set_secret(secret_ref, value)?;
        }
        None => {}
    }
    Ok(())
}

fn map_provider_profile(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProviderProfileDto> {
    let secret_ref = row.get::<_, String>(9)?;
    Ok(ProviderProfileDto {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: provider_kind_from_db(&row.get::<_, String>(2)?).map_err(to_sql_error)?,
        base_url: row.get(3)?,
        default_model: row.get(4)?,
        default_embedding_model: row.get(5)?,
        enabled: int_to_bool(row.get(6)?),
        timeout_ms: row.get::<_, i64>(7)? as u64,
        max_retries: row.get::<_, i64>(8)? as u32,
        secret_ref: secret_ref.clone(),
        has_secret: !secret_ref.trim().is_empty()
            && secrets::has_secret(&secret_ref).unwrap_or(false),
        config: value_from_str(
            &row.get::<_, String>(10)?,
            "ai_provider_profiles.config_json",
        )
        .map_err(to_sql_error)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

fn map_vector_store_profile(row: &rusqlite::Row<'_>) -> rusqlite::Result<VectorStoreProfileDto> {
    let secret_ref = row.get::<_, String>(7)?;
    Ok(VectorStoreProfileDto {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: VectorStoreKind::Qdrant,
        base_url: row.get(2)?,
        collection_name: row.get(3)?,
        enabled: int_to_bool(row.get(4)?),
        timeout_ms: row.get::<_, i64>(5)? as u64,
        max_retries: row.get::<_, i64>(6)? as u32,
        secret_ref: secret_ref.clone(),
        has_secret: !secret_ref.trim().is_empty()
            && secrets::has_secret(&secret_ref).unwrap_or(false),
        config: value_from_str(
            &row.get::<_, String>(8)?,
            "ai_vector_store_profiles.config_json",
        )
        .map_err(to_sql_error)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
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

fn provider_health_to_db(status: ProviderHealthStatus) -> &'static str {
    match status {
        ProviderHealthStatus::Unknown => "unknown",
        ProviderHealthStatus::Healthy => "healthy",
        ProviderHealthStatus::Degraded => "degraded",
        ProviderHealthStatus::Unhealthy => "unhealthy",
        ProviderHealthStatus::CircuitOpen => "circuitOpen",
    }
}

fn provider_health_from_db(value: &str) -> Result<ProviderHealthStatus> {
    match value {
        "unknown" => Ok(ProviderHealthStatus::Unknown),
        "healthy" => Ok(ProviderHealthStatus::Healthy),
        "degraded" => Ok(ProviderHealthStatus::Degraded),
        "unhealthy" => Ok(ProviderHealthStatus::Unhealthy),
        "circuitOpen" => Ok(ProviderHealthStatus::CircuitOpen),
        other => Err(AppError::Database(format!(
            "Unsupported provider health `{other}`"
        ))),
    }
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
