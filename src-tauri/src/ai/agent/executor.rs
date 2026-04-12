use serde_json::json;

use crate::ai::models::ToolSchema;

#[derive(Clone, Default)]
pub struct ToolExecutor;

impl ToolExecutor {
    pub fn new() -> Self {
        Self
    }

    pub fn definitions(&self) -> Vec<ToolSchema> {
        vec![ToolSchema {
            name: "page_action".to_string(),
            description:
                "Request a strict current-page automation action and wait for the UI result."
                    .to_string(),
            input_schema: json!({
                "type": "object",
                "required": ["actionKey"],
                "properties": {
                    "actionKey": { "type": "string" },
                    "title": { "type": "string" },
                    "payload": { "type": "object" },
                    "mutating": { "type": "boolean" },
                    "pageId": { "type": "string" }
                }
            }),
        }]
    }
}
