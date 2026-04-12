use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::chat::{ChatTaskHint, PageContextSnapshotDto, ProviderSnapshotDto};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AgentRunStatus {
    Pending,
    Running,
    Succeeded,
    Failed,
    Canceled,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AgentStepStatus {
    Pending,
    Running,
    Succeeded,
    Failed,
    Canceled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentRunDto {
    pub id: String,
    pub thread_id: String,
    pub status: AgentRunStatus,
    pub question: String,
    pub answer: String,
    pub error: String,
    pub page_context: PageContextSnapshotDto,
    pub provider_snapshot: ProviderSnapshotDto,
    #[serde(default)]
    pub runtime_metadata: Value,
    pub task_hint: ChatTaskHint,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStepDto {
    pub id: String,
    pub run_id: String,
    pub step_order: i64,
    pub step_type: String,
    pub title: String,
    pub status: AgentStepStatus,
    pub detail: String,
    #[serde(default)]
    pub input: Value,
    #[serde(default)]
    pub output: Value,
    pub started_at: i64,
    pub updated_at: i64,
    pub finished_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolCallRecordDto {
    pub id: String,
    pub run_id: String,
    pub step_id: String,
    pub tool_name: String,
    pub status: String,
    #[serde(default)]
    pub input: Value,
    #[serde(default)]
    pub output: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunEventDto {
    pub id: String,
    pub run_id: String,
    pub seq: u64,
    pub category: String,
    pub title: String,
    pub detail: String,
    #[serde(default)]
    pub data: Value,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderThreadSessionDto {
    pub thread_id: String,
    pub provider_id: String,
    pub provider_kind: super::config::ProviderKind,
    pub session_id: String,
    #[serde(default)]
    pub workspace_root: String,
    #[serde(default)]
    pub config_hash: String,
    #[serde(default)]
    pub metadata: Value,
    pub updated_at: i64,
}
