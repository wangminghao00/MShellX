use serde::Deserialize;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::errors::Result;
use crate::services::scripts::{
    self as script_store, ScriptRecord as ScriptRecordDto,
};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptsReplaceRequest {
    pub records: Vec<ScriptRecordDto>,
}

#[tauri::command]
pub fn scripts_list(locale: Option<String>) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, script_store::list_scripts())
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
            script_store::get_script(&id)
        })(),
    )
}

#[tauri::command]
pub fn scripts_upsert(
    record: ScriptRecordDto,
    locale: Option<String>,
) -> Result<ApiResponse<ScriptRecordDto>> {
    ok_local(locale, script_store::upsert_script(record))
}

#[tauri::command]
pub fn scripts_delete(id: String, locale: Option<String>) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        (|| {
            let id = normalize_required_string(id, "id")?;
            script_store::delete_script(&id)
        })(),
    )
}

#[tauri::command]
pub fn scripts_replace(
    request: ScriptsReplaceRequest,
    locale: Option<String>,
) -> Result<ApiResponse<Vec<ScriptRecordDto>>> {
    ok_local(locale, script_store::replace_scripts(request.records))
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
