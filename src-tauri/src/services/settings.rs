use rusqlite::params;
use serde_json::{json, Value};

use crate::db;
use crate::errors::{AppError, Result};

#[derive(Debug, Clone, Default)]
pub struct SettingsService;

impl SettingsService {
    #[must_use]
    pub fn new() -> Self {
        Self
    }

    pub fn get_app_config(&self) -> Result<Value> {
        let value = db::query_optional(
            "SELECT config_json FROM app_config_store WHERE singleton_key = 1",
            [],
            |row| row.get::<_, String>(0),
        )?;

        match value {
            Some(raw) => parse_config_json(&raw),
            None => Ok(json!({})),
        }
    }

    pub fn save_app_config(&self, value: Value) -> Result<Value> {
        if !value.is_object() {
            return Err(AppError::InvalidPayload(
                "app settings payload must be an object".to_string(),
            ));
        }

        let encoded = serde_json::to_string(&value).map_err(|error| {
            AppError::Serialization(format!("Serialize app settings failed: {error}"))
        })?;
        let updated_at = crate::utils::unix_timestamp_ms() as i64;

        db::execute(
            "INSERT INTO app_config_store (singleton_key, config_json, updated_at)
             VALUES (1, ?1, ?2)
             ON CONFLICT(singleton_key) DO UPDATE SET
               config_json = excluded.config_json,
               updated_at = excluded.updated_at",
            params![encoded, updated_at],
        )?;

        self.get_app_config()
    }
}

fn parse_config_json(raw: &str) -> Result<Value> {
    serde_json::from_str::<Value>(raw).map_err(|error| {
        AppError::Serialization(format!("Decode app settings failed: {error}"))
    })
}

#[cfg(test)]
mod tests {
    use std::sync::Once;

    use serde_json::json;

    use super::SettingsService;

    fn init_db() {
        static INIT: Once = Once::new();
        INIT.call_once(|| {
            crate::db::init().expect("test db should initialize");
        });
    }

    #[test]
    fn save_and_load_app_config_roundtrip() {
        init_db();
        let service = SettingsService::new();
        let saved = service
            .save_app_config(json!({
                "theme": "dark",
                "language": "en-US",
                "monitorRefreshInterval": 5000
            }))
            .expect("settings save should succeed");

        assert_eq!(saved["theme"], json!("dark"));
        assert_eq!(saved["language"], json!("en-US"));

        let loaded = service.get_app_config().expect("settings load should succeed");
        assert_eq!(loaded["monitorRefreshInterval"], json!(5000));
    }
}
