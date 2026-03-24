use serde::{Deserialize, Serialize};

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::db;
use crate::errors::Result;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantDraftRecordDto {
    pub draft_key: String,
    pub value: String,
    pub source: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantDraftSetRequest {
    pub draft_key: String,
    pub value: String,
    pub source: String,
}

#[tauri::command]
pub fn assistant_draft_get(
    draft_key: String,
    locale: Option<String>,
) -> Result<ApiResponse<Option<AssistantDraftRecordDto>>> {
    ok_local(
        locale,
        (|| {
            let draft_key = normalize_required_string(draft_key, "draft_key")?;
            load_draft(&draft_key)
        })(),
    )
}

#[tauri::command]
pub fn assistant_draft_set(
    request: AssistantDraftSetRequest,
    locale: Option<String>,
) -> Result<ApiResponse<AssistantDraftRecordDto>> {
    ok_local(
        locale,
        (|| {
            let draft_key = normalize_required_string(request.draft_key, "draft_key")?;
            store_draft(&draft_key, &request.value, &request.source)
        })(),
    )
}

fn load_draft(draft_key: &str) -> Result<Option<AssistantDraftRecordDto>> {
    db::query_optional(
        "SELECT draft_key, value, source, updated_at
         FROM assistant_drafts
         WHERE draft_key = ?1",
        rusqlite::params![draft_key],
        |row| {
            Ok(AssistantDraftRecordDto {
                draft_key: row.get(0)?,
                value: row.get(1)?,
                source: row.get(2)?,
                updated_at: row.get(3)?,
            })
        },
    )
}

fn store_draft(draft_key: &str, value: &str, source: &str) -> Result<AssistantDraftRecordDto> {
    let now = crate::utils::unix_timestamp_ms() as i64;
    let source = source.trim();
    let normalized_source = if source.is_empty() {
        "ai-assistant"
    } else {
        source
    };

    db::execute(
        "INSERT INTO assistant_drafts (draft_key, value, source, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(draft_key) DO UPDATE SET
           value = excluded.value,
           source = excluded.source,
           updated_at = excluded.updated_at",
        rusqlite::params![draft_key, value, normalized_source, now],
    )?;

    Ok(AssistantDraftRecordDto {
        draft_key: draft_key.to_string(),
        value: value.to_string(),
        source: normalized_source.to_string(),
        updated_at: now,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{AssistantDraftRecordDto, AssistantDraftSetRequest};

    #[test]
    fn contract_assistant_draft_record_serializes_camel_case_fields() {
        let record = AssistantDraftRecordDto {
            draft_key: "ai-assistant".to_string(),
            value: "draft body".to_string(),
            source: "ai-assistant".to_string(),
            updated_at: 42,
        };

        let encoded =
            serde_json::to_value(record).expect("assistant draft record should encode");

        assert_eq!(encoded["draftKey"], json!("ai-assistant"));
        assert_eq!(encoded["value"], json!("draft body"));
        assert_eq!(encoded["source"], json!("ai-assistant"));
        assert_eq!(encoded["updatedAt"], json!(42));
    }

    #[test]
    fn contract_assistant_draft_set_request_deserializes_camel_case_fields() {
        let raw = json!({
            "draftKey": "workspace-note",
            "value": "hello",
            "source": "ai-assistant"
        });

        let decoded: AssistantDraftSetRequest =
            serde_json::from_value(raw).expect("assistant draft set request should decode");

        assert_eq!(decoded.draft_key, "workspace-note");
        assert_eq!(decoded.value, "hello");
        assert_eq!(decoded.source, "ai-assistant");
    }
}
