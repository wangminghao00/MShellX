use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::db::path::resolve_data_dir;
use crate::errors::{AppError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRecordDto {
    pub id: String,
    pub name: String,
    pub r#type: String,
    pub commands: Vec<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptsReplaceRequest {
    pub records: Vec<ScriptRecordDto>,
}

#[tauri::command]
pub fn scripts_list(locale: Option<String>) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, load_all_scripts())
}

#[tauri::command]
pub fn scripts_get(
    id: String,
    locale: Option<String>,
) -> Result<ApiResponse<Option<ScriptRecordDto>>> {
    ok_local(
        locale,
        (|| {
            let id = normalize_required_string(id, "id")?;
            read_script(&id)
        })(),
    )
}

#[tauri::command]
pub fn scripts_upsert(
    record: ScriptRecordDto,
    locale: Option<String>,
) -> Result<ApiResponse<ScriptRecordDto>> {
    ok_local(locale, upsert_script(record))
}

#[tauri::command]
pub fn scripts_delete(id: String, locale: Option<String>) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        (|| {
            let id = normalize_required_string(id, "id")?;
            delete_script(&id)
        })(),
    )
}

#[tauri::command]
pub fn scripts_replace(
    request: ScriptsReplaceRequest,
    locale: Option<String>,
) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, replace_scripts(request.records))
}

fn scripts_dir() -> Result<PathBuf> {
    let dir = resolve_data_dir().join("scripts");
    fs::create_dir_all(&dir)
        .map_err(|error| AppError::Other(format!("Create scripts directory failed: {error}")))?;
    Ok(dir)
}

fn script_path(id: &str) -> Result<PathBuf> {
    validate_script_id(id)?;
    Ok(scripts_dir()?.join(format!("{id}.json")))
}

fn validate_script_id(id: &str) -> Result<()> {
    if id.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired("id"));
    }
    if id.chars().any(|ch| matches!(ch, '\\' | '/' | ':')) || id.contains("..") {
        return Err(AppError::InvalidPayload(
            "script id contains invalid path characters".to_string(),
        ));
    }
    Ok(())
}

fn validate_script_record(record: &ScriptRecordDto) -> Result<()> {
    validate_script_id(&record.id)?;
    if record.name.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired("name"));
    }
    if !matches!(record.r#type.as_str(), "shell" | "workflow") {
        return Err(AppError::InvalidPayload(
            "script type must be `shell` or `workflow`".to_string(),
        ));
    }
    if record.commands.iter().any(|item| item.trim().is_empty()) {
        return Err(AppError::InvalidPayload(
            "script commands cannot contain empty entries".to_string(),
        ));
    }
    Ok(())
}

fn load_all_scripts() -> Result<Vec<ScriptRecordDto>> {
    let dir = scripts_dir()?;
    let mut results = Vec::new();

    for entry in fs::read_dir(&dir)
        .map_err(|error| AppError::Other(format!("Read scripts directory failed: {error}")))?
    {
        let entry = entry
            .map_err(|error| AppError::Other(format!("Read scripts entry failed: {error}")))?;
        let path = entry.path();
        if !is_json_file(&path) {
            continue;
        }
        results.push(read_script_from_path(&path)?);
    }

    results.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
    Ok(results)
}

fn read_script(id: &str) -> Result<Option<ScriptRecordDto>> {
    let path = script_path(id)?;
    if !path.exists() {
        return Ok(None);
    }
    read_script_from_path(&path).map(Some)
}

fn read_script_from_path(path: &Path) -> Result<ScriptRecordDto> {
    let raw = fs::read_to_string(path)
        .map_err(|error| AppError::Other(format!("Read script file failed: {error}")))?;
    let record = serde_json::from_str::<ScriptRecordDto>(&raw).map_err(|error| {
        AppError::InvalidPayload(format!(
            "Decode script file `{}` failed: {error}",
            path.display()
        ))
    })?;
    validate_script_record(&record)?;
    Ok(record)
}

fn upsert_script(record: ScriptRecordDto) -> Result<ScriptRecordDto> {
    validate_script_record(&record)?;
    let path = script_path(&record.id)?;
    let raw = serde_json::to_string_pretty(&record).map_err(|error| {
        AppError::Serialization(format!("Serialize script record failed: {error}"))
    })?;
    fs::write(path, raw)
        .map_err(|error| AppError::Other(format!("Write script file failed: {error}")))?;
    Ok(record)
}

fn delete_script(id: &str) -> Result<()> {
    let path = script_path(id)?;
    if !path.exists() {
        return Ok(());
    }
    fs::remove_file(path)
        .map_err(|error| AppError::Other(format!("Delete script file failed: {error}")))?;
    Ok(())
}

fn replace_scripts(records: Vec<ScriptRecordDto>) -> Result<Vec<ScriptRecordDto>> {
    let dir = scripts_dir()?;
    for record in &records {
        validate_script_record(record)?;
    }

    if dir.exists() {
        fs::remove_dir_all(&dir)
            .map_err(|error| AppError::Other(format!("Reset scripts directory failed: {error}")))?;
    }
    fs::create_dir_all(&dir)
        .map_err(|error| AppError::Other(format!("Create scripts directory failed: {error}")))?;

    for record in &records {
        let raw = serde_json::to_string_pretty(record).map_err(|error| {
            AppError::Serialization(format!("Serialize script record failed: {error}"))
        })?;
        fs::write(dir.join(format!("{}.json", record.id)), raw)
            .map_err(|error| AppError::Other(format!("Write script file failed: {error}")))?;
    }

    let mut next = records;
    next.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
    Ok(next)
}

fn is_json_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("json"))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{ScriptRecordDto, ScriptsReplaceRequest};

    #[test]
    fn contract_script_record_serializes_camel_case_fields() {
        let record = ScriptRecordDto {
            id: "script-1".to_string(),
            name: "Restart".to_string(),
            r#type: "shell".to_string(),
            commands: vec!["echo hello".to_string(), "whoami".to_string()],
            created_at: 10,
            updated_at: 20,
        };

        let encoded = serde_json::to_value(record).expect("script record should encode");

        assert_eq!(encoded["id"], json!("script-1"));
        assert_eq!(encoded["name"], json!("Restart"));
        assert_eq!(encoded["type"], json!("shell"));
        assert_eq!(encoded["commands"][1], json!("whoami"));
        assert_eq!(encoded["createdAt"], json!(10));
        assert_eq!(encoded["updatedAt"], json!(20));
    }

    #[test]
    fn contract_scripts_replace_request_deserializes_records_array() {
        let raw = json!({
            "records": [
                {
                    "id": "script-2",
                    "name": "Cleanup",
                    "type": "workflow",
                    "commands": ["rm -rf /tmp/demo"],
                    "createdAt": 1,
                    "updatedAt": 2
                }
            ]
        });

        let decoded: ScriptsReplaceRequest =
            serde_json::from_value(raw).expect("scripts replace request should decode");

        assert_eq!(decoded.records.len(), 1);
        assert_eq!(decoded.records[0].id, "script-2");
        assert_eq!(decoded.records[0].r#type, "workflow");
        assert_eq!(decoded.records[0].commands[0], "rm -rf /tmp/demo");
    }
}
