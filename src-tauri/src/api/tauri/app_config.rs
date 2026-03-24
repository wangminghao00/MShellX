use serde_json::Value;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::db;
use crate::errors::{AppError, Result};

#[tauri::command]
pub fn config_get(locale: Option<String>) -> Result<ApiResponse<Option<Value>>> {
    ok_local(locale, load_app_config())
}

#[tauri::command]
pub fn config_set(config: Value, locale: Option<String>) -> Result<ApiResponse<Value>> {
    ok_local(locale, store_app_config(config))
}

fn load_app_config() -> Result<Option<Value>> {
    db::query_optional(
        "SELECT config_json FROM app_config WHERE config_id = 1",
        [],
        |row| row.get::<_, String>(0),
    )?
    .map(|raw| {
        serde_json::from_str::<Value>(&raw)
            .map_err(|error| AppError::Database(format!("Decode app_config JSON failed: {error}")))
    })
    .transpose()
}

fn store_app_config(config: Value) -> Result<Value> {
    if !config.is_object() {
        return Err(AppError::InvalidPayload(
            "config_set expects a JSON object".to_string(),
        ));
    }

    let raw = serde_json::to_string(&config).map_err(|error| {
        AppError::Serialization(format!("Serialize app_config JSON failed: {error}"))
    })?;
    let now = crate::utils::unix_timestamp_ms() as i64;

    db::execute(
        "INSERT INTO app_config (config_id, config_json, updated_at)
         VALUES (1, ?1, ?2)
         ON CONFLICT(config_id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at",
        rusqlite::params![raw, now],
    )?;

    Ok(config)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::store_app_config;

    #[test]
    fn contract_app_config_rejects_non_object_payload() {
        let error = store_app_config(json!(["not-an-object"]))
            .expect_err("config_set should reject non-object payload");

        assert_eq!(error.code().value(), 1002);
        assert!(
            error
                .to_string()
                .contains("config_set expects a JSON object"),
            "unexpected error: {error}"
        );
    }
}
