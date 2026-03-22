use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ScriptTypeDto {
    Shell,
    Workflow,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRecordDto {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub script_type: ScriptTypeDto,
    pub commands: Vec<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateScriptRequest {
    pub name: Option<String>,
    #[serde(rename = "type")]
    pub script_type: Option<ScriptTypeDto>,
    pub commands: Option<Vec<String>>,
    pub updated_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceScriptsRequest {
    pub records: Vec<ScriptRecordDto>,
}
