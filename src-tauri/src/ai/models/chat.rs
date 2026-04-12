use std::pin::Pin;

use futures_util::Stream;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::agent::{AgentRunDto, AgentStepDto, RunEventDto, ToolCallRecordDto};
use super::config::ProviderKind;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ChatTaskHint {
    Code,
    #[default]
    General,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ChatProviderMode {
    #[default]
    Auto,
    Explicit,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageContextSnapshotDto {
    pub page_id: String,
    pub page_path: String,
    pub page_title: String,
    pub summary: String,
    pub active_session_id: Option<String>,
    #[serde(default)]
    pub selected_entity: Value,
    #[serde(default)]
    pub active_target: Value,
    #[serde(default)]
    pub available_actions: Vec<PageActionDescriptorDto>,
    #[serde(default)]
    pub context_version: String,
    #[serde(default)]
    pub data: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageActionDescriptorDto {
    pub key: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub mutating: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageActionRequestDto {
    pub run_id: String,
    pub action_id: String,
    pub page_id: String,
    pub action_key: String,
    pub title: String,
    #[serde(default)]
    pub payload: Value,
    #[serde(default)]
    pub mutating: bool,
    #[serde(default)]
    pub requires_confirmation: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageActionResultDto {
    pub run_id: String,
    pub action_id: String,
    pub status: String,
    #[serde(default)]
    pub output: Value,
    #[serde(default)]
    pub error: String,
    pub page_context: PageContextSnapshotDto,
    pub page_switched: Option<PageSwitchedDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageSwitchedDto {
    pub from_page_id: String,
    pub from_page_path: String,
    pub to_page_id: String,
    pub to_page_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatThreadDto {
    pub id: String,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageDto {
    pub id: String,
    pub thread_id: String,
    pub run_id: Option<String>,
    pub role: String,
    pub content: String,
    pub status: String,
    #[serde(default)]
    pub context: Value,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSnapshotDto {
    pub provider_id: Option<String>,
    pub provider_kind: Option<ProviderKind>,
    #[serde(default)]
    pub model_snapshot: String,
    #[serde(default)]
    pub reasoning_snapshot: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRequest {
    #[serde(skip)]
    pub run_id: String,
    pub thread_id: Option<String>,
    pub message: String,
    pub page_context: PageContextSnapshotDto,
    #[serde(skip)]
    pub page_switched: Option<PageSwitchedDto>,
    pub provider_id: Option<String>,
    #[serde(default)]
    pub provider_mode: ChatProviderMode,
    pub model: Option<String>,
    pub reasoning_effort: Option<String>,
    #[serde(default)]
    pub task_hint: ChatTaskHint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamStartRequestDto {
    pub thread_id: Option<String>,
    pub message: String,
    pub page_context: PageContextSnapshotDto,
    pub provider_id: Option<String>,
    #[serde(default)]
    pub provider_mode: ChatProviderMode,
    pub model: Option<String>,
    pub reasoning_effort: Option<String>,
    #[serde(default)]
    pub create_new_thread: bool,
    #[serde(default)]
    pub task_hint: ChatTaskHint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamSessionDto {
    pub run_id: String,
    pub slot_id: String,
    pub session_id: String,
    pub last_seq: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamStartResultDto {
    pub thread: ChatThreadDto,
    pub run: AgentRunDto,
    pub user_message: ChatMessageDto,
    pub assistant_message: ChatMessageDto,
    pub stream_session: AiStreamSessionDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadDetailDto {
    pub thread: ChatThreadDto,
    #[serde(default)]
    pub messages: Vec<ChatMessageDto>,
    #[serde(default)]
    pub runs: Vec<AgentRunDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum ChatChunkPayload {
    StepUpdated {
        step: AgentStepDto,
    },
    ProviderSelected {
        snapshot: ProviderSnapshotDto,
    },
    ProviderSession {
        session_id: String,
        resumed: bool,
        #[serde(default)]
        workspace_root: String,
        #[serde(default)]
        thread_session_bound: bool,
        #[serde(default)]
        binding_mode: String,
    },
    ProviderEvent {
        category: String,
        title: String,
        detail: String,
        #[serde(default)]
        data: Value,
    },
    PageSwitched {
        event: PageSwitchedDto,
    },
    ActionRequest {
        request: PageActionRequestDto,
    },
    ActionStatus {
        action_id: String,
        status: String,
        #[serde(default)]
        output: Value,
        #[serde(default)]
        error: String,
    },
    TextDelta {
        delta: String,
    },
    ToolCall {
        call: LlmToolCall,
    },
    ToolResult {
        call_id: String,
        tool_name: String,
        output: Value,
        is_error: bool,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ChatChunk {
    Chunk {
        run_id: String,
        seq: u64,
        payload: ChatChunkPayload,
    },
    Done {
        run_id: String,
    },
    Error {
        run_id: String,
        message: String,
    },
    Canceled {
        run_id: String,
    },
}

pub type ChatStream = Pin<Box<dyn Stream<Item = ChatChunk> + Send>>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRunSnapshotDto {
    pub run: AgentRunDto,
    pub assistant_message: ChatMessageDto,
    #[serde(default)]
    pub steps: Vec<AgentStepDto>,
    #[serde(default)]
    pub tool_calls: Vec<ToolCallRecordDto>,
    #[serde(default)]
    pub events: Vec<RunEventDto>,
    pub last_seq: u64,
}

#[derive(Debug, Clone)]
pub struct LlmMessage {
    pub role: String,
    pub content: String,
    pub tool_calls: Vec<LlmToolCall>,
    pub tool_call_id: Option<String>,
    pub tool_name: Option<String>,
    pub is_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
}

#[derive(Debug, Clone)]
pub struct ProviderChatRequest {
    pub run_id: String,
    pub thread_id: Option<String>,
    pub provider_id: String,
    pub model: String,
    pub reasoning_effort: String,
    pub prompt: String,
    pub messages: Vec<LlmMessage>,
    pub page_context: PageContextSnapshotDto,
    pub page_switched: Option<PageSwitchedDto>,
    pub tool_schema: Vec<ToolSchema>,
    pub timeout_ms: u64,
}

#[derive(Debug, Clone)]
pub struct ToolSchema {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
}

#[derive(Debug, Clone)]
pub enum ProviderChunk {
    ProviderSession {
        session_id: String,
        resumed: bool,
        workspace_root: String,
    },
    ProviderEvent {
        category: String,
        title: String,
        detail: String,
        data: Value,
    },
    PageSwitched {
        event: PageSwitchedDto,
    },
    ActionRequest {
        request: PageActionRequestDto,
    },
    ActionStatus {
        action_id: String,
        status: String,
        output: Value,
        error: String,
    },
    TextDelta(String),
    ToolCall(LlmToolCall),
    Completed,
    Error(String),
    Canceled,
}

pub type ProviderStream = Pin<Box<dyn Stream<Item = ProviderChunk> + Send>>;
