use base64::Engine;
use serde_json::Value;
use std::fs;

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

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalBackgroundImageSavePayload {
    pub data_url: String,
}

#[tauri::command]
pub fn terminal_background_image_save(
    payload: TerminalBackgroundImageSavePayload,
    locale: Option<String>,
) -> Result<ApiResponse<String>> {
    ok_local(locale, save_terminal_background_image(payload))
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

fn save_terminal_background_image(payload: TerminalBackgroundImageSavePayload) -> Result<String> {
    const PNG_DATA_URL_PREFIX: &str = "data:image/png;base64,";
    const MAX_BACKGROUND_IMAGE_BYTES: usize = 8 * 1024 * 1024;

    let raw = payload.data_url.trim();
    if !raw.starts_with(PNG_DATA_URL_PREFIX) {
        return Err(AppError::InvalidPayload(
            "terminal_background_image_save expects PNG data URL".to_string(),
        ));
    }

    let encoded = &raw[PNG_DATA_URL_PREFIX.len()..];
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|error| {
            AppError::InvalidPayload(format!(
                "terminal_background_image_save decode failed: {error}"
            ))
        })?;

    if bytes.is_empty() {
        return Err(AppError::InvalidPayload(
            "terminal_background_image_save payload is empty".to_string(),
        ));
    }

    if bytes.len() > MAX_BACKGROUND_IMAGE_BYTES {
        return Err(AppError::InvalidPayload(
            "terminal_background_image_save payload exceeds max size".to_string(),
        ));
    }

    let target_path = crate::host::resolve_app_data_dir()
        .join("terminal")
        .join("background")
        .join("custom-background.png");

    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            AppError::Other(format!(
                "terminal_background_image_save create dir failed: {error}"
            ))
        })?;
    }

    fs::write(&target_path, bytes).map_err(|error| {
        AppError::Other(format!(
            "terminal_background_image_save write file failed: {error}"
        ))
    })?;

    Ok(target_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        save_terminal_background_image, store_app_config, TerminalBackgroundImageSavePayload,
    };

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

    #[test]
    fn contract_terminal_background_image_rejects_non_png_data_url() {
        let error = save_terminal_background_image(TerminalBackgroundImageSavePayload {
            data_url: "data:image/jpeg;base64,Zm9v".to_string(),
        })
        .expect_err("terminal_background_image_save should reject non-png payload");

        assert_eq!(error.code().value(), 1002);
        assert!(
            error
                .to_string()
                .contains("terminal_background_image_save expects PNG data URL"),
            "unexpected error: {error}"
        );
    }
}
