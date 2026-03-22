use rusqlite::{params, Row};

use crate::db;
use crate::errors::{AppError, Result};
use crate::types::{ScriptRecordDto, ScriptTypeDto, UpdateScriptRequest};

#[derive(Debug, Clone, Default)]
pub struct ScriptService;

impl ScriptService {
    #[must_use]
    pub fn new() -> Self {
        Self
    }

    pub fn list(&self) -> Result<Vec<ScriptRecordDto>> {
        db::query_list(
            "SELECT id, name, type, commands_json, created_at, updated_at
             FROM script_records
             ORDER BY updated_at DESC, created_at DESC, id ASC",
            [],
            map_script_row,
        )
    }

    pub fn get(&self, id: &str) -> Result<Option<ScriptRecordDto>> {
        db::query_optional(
            "SELECT id, name, type, commands_json, created_at, updated_at
             FROM script_records
             WHERE id = ?1",
            params![id],
            map_script_row,
        )
    }

    pub fn create(&self, record: ScriptRecordDto) -> Result<ScriptRecordDto> {
        let record = normalize_script_record(record)?;
        db::execute(
            "INSERT INTO script_records (id, name, type, commands_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                record.id,
                record.name,
                script_type_to_db(record.script_type),
                serialize_commands(&record.commands)?,
                record.created_at,
                record.updated_at,
            ],
        )?;
        self.require(record.id.as_str())
    }

    pub fn update(&self, id: &str, request: UpdateScriptRequest) -> Result<ScriptRecordDto> {
        let current = self.require(id)?;
        let next = normalize_script_record(ScriptRecordDto {
            id: current.id,
            name: request.name.unwrap_or(current.name),
            script_type: request.script_type.unwrap_or(current.script_type),
            commands: request.commands.unwrap_or(current.commands),
            created_at: current.created_at,
            updated_at: request.updated_at.unwrap_or(current.updated_at),
        })?;

        db::execute(
            "UPDATE script_records
             SET name = ?2,
                 type = ?3,
                 commands_json = ?4,
                 updated_at = ?5
             WHERE id = ?1",
            params![
                id,
                next.name,
                script_type_to_db(next.script_type),
                serialize_commands(&next.commands)?,
                next.updated_at,
            ],
        )?;

        self.require(id)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        let deleted = db::execute("DELETE FROM script_records WHERE id = ?1", params![id])?;
        if deleted == 0 {
            return Err(script_not_found(id));
        }
        Ok(())
    }

    pub fn replace_all(&self, records: Vec<ScriptRecordDto>) -> Result<Vec<ScriptRecordDto>> {
        let normalized = records
            .into_iter()
            .map(normalize_script_record)
            .collect::<Result<Vec<_>>>()?;

        db::with_tx(|tx| {
            db::tx_execute(tx, "DELETE FROM script_records", [])?;
            for record in &normalized {
                db::tx_execute(
                    tx,
                    "INSERT INTO script_records (id, name, type, commands_json, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![
                        record.id,
                        record.name,
                        script_type_to_db(record.script_type),
                        serialize_commands(&record.commands)?,
                        record.created_at,
                        record.updated_at,
                    ],
                )?;
            }
            Ok(())
        })?;

        self.list()
    }

    fn require(&self, id: &str) -> Result<ScriptRecordDto> {
        self.get(id)?.ok_or_else(|| script_not_found(id))
    }
}

fn normalize_script_record(record: ScriptRecordDto) -> Result<ScriptRecordDto> {
    let id = record.id.trim().to_string();
    if id.is_empty() {
        return Err(AppError::InvalidArgumentRequired("id"));
    }

    let name = record.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::InvalidArgumentRequired("name"));
    }

    let commands = record
        .commands
        .into_iter()
        .map(|command| command.trim().to_string())
        .filter(|command| !command.is_empty())
        .collect::<Vec<_>>();

    Ok(ScriptRecordDto {
        id,
        name,
        script_type: record.script_type,
        commands,
        created_at: record.created_at,
        updated_at: record.updated_at.max(record.created_at),
    })
}

fn serialize_commands(commands: &[String]) -> Result<String> {
    serde_json::to_string(commands).map_err(|error| {
        AppError::Serialization(format!("Serialize script commands failed: {error}"))
    })
}

fn map_script_row(row: &Row<'_>) -> rusqlite::Result<ScriptRecordDto> {
    let raw_type: String = row.get(2)?;
    let raw_commands: String = row.get(3)?;
    let commands = serde_json::from_str::<Vec<String>>(&raw_commands).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            3,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })?;

    Ok(ScriptRecordDto {
        id: row.get(0)?,
        name: row.get(1)?,
        script_type: script_type_from_db(&raw_type)?,
        commands,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn script_type_to_db(value: ScriptTypeDto) -> &'static str {
    match value {
        ScriptTypeDto::Shell => "shell",
        ScriptTypeDto::Workflow => "workflow",
    }
}

fn script_type_from_db(value: &str) -> rusqlite::Result<ScriptTypeDto> {
    match value {
        "shell" => Ok(ScriptTypeDto::Shell),
        "workflow" => Ok(ScriptTypeDto::Workflow),
        other => Err(rusqlite::Error::FromSqlConversionFailure(
            2,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("Unsupported script type: {other}"),
            )),
        )),
    }
}

fn script_not_found(id: &str) -> AppError {
    AppError::Other(format!("Script not found: {id}"))
}

#[cfg(test)]
mod tests {
    use std::sync::Once;

    use super::{ScriptRecordDto, ScriptService, ScriptTypeDto, UpdateScriptRequest};

    fn init_db() {
        static INIT: Once = Once::new();
        INIT.call_once(|| {
            crate::db::init().expect("test db should initialize");
        });
    }

    fn unique_id(prefix: &str) -> String {
        format!("{prefix}-{}", crate::utils::generate_id())
    }

    #[test]
    fn create_list_update_and_delete_script_records() {
        init_db();
        let service = ScriptService::new();
        let id = unique_id("script-test");

        let created = service
            .create(ScriptRecordDto {
                id: id.clone(),
                name: "  Example Script  ".to_string(),
                script_type: ScriptTypeDto::Shell,
                commands: vec![" echo hello ".to_string(), "".to_string()],
                created_at: 100,
                updated_at: 200,
            })
            .expect("script should be created");
        assert_eq!(created.name, "Example Script");
        assert_eq!(created.commands, vec!["echo hello"]);

        let listed = service.list().expect("scripts should list");
        assert!(listed.iter().any(|item| item.id == id));

        let updated = service
            .update(
                &id,
                UpdateScriptRequest {
                    name: Some("Updated Script".to_string()),
                    script_type: Some(ScriptTypeDto::Workflow),
                    commands: Some(vec!["step one".to_string(), "step two".to_string()]),
                    updated_at: Some(300),
                },
            )
            .expect("script should update");
        assert_eq!(updated.name, "Updated Script");
        assert_eq!(updated.script_type, ScriptTypeDto::Workflow);
        assert_eq!(updated.commands.len(), 2);

        service.delete(&id).expect("script should delete");
        let fetched = service.get(&id).expect("lookup should succeed");
        assert!(fetched.is_none());
    }
}


