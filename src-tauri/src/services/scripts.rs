use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::db::path::resolve_data_dir;
use crate::errors::{AppError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRecord {
    pub id: String,
    pub name: String,
    pub r#type: String,
    pub commands: Vec<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

pub fn list_scripts() -> Result<Vec<ScriptRecord>> {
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

pub fn get_script(id: &str) -> Result<Option<ScriptRecord>> {
    let path = script_path(id)?;
    if !path.exists() {
        return Ok(None);
    }
    read_script_from_path(&path).map(Some)
}

pub fn upsert_script(record: ScriptRecord) -> Result<ScriptRecord> {
    validate_script_record(&record)?;
    let path = script_path(&record.id)?;
    let raw = serde_json::to_string_pretty(&record).map_err(|error| {
        AppError::Serialization(format!("Serialize script record failed: {error}"))
    })?;
    fs::write(path, raw)
        .map_err(|error| AppError::Other(format!("Write script file failed: {error}")))?;
    Ok(record)
}

pub fn delete_script(id: &str) -> Result<()> {
    let path = script_path(id)?;
    if !path.exists() {
        return Ok(());
    }
    fs::remove_file(path)
        .map_err(|error| AppError::Other(format!("Delete script file failed: {error}")))?;
    Ok(())
}

pub fn replace_scripts(records: Vec<ScriptRecord>) -> Result<Vec<ScriptRecord>> {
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

fn validate_script_record(record: &ScriptRecord) -> Result<()> {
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

fn read_script_from_path(path: &Path) -> Result<ScriptRecord> {
    let raw = fs::read_to_string(path)
        .map_err(|error| AppError::Other(format!("Read script file failed: {error}")))?;
    let record = serde_json::from_str::<ScriptRecord>(&raw).map_err(|error| {
        AppError::InvalidPayload(format!(
            "Decode script file `{}` failed: {error}",
            path.display()
        ))
    })?;
    validate_script_record(&record)?;
    Ok(record)
}

fn is_json_file(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("json"))
}
