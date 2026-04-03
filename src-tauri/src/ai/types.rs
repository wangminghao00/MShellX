use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProviderKind {
    Codex,
    OpenAi,
    Claude,
    Ollama,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RouteKind {
    Chat,
    Embedding,
    VectorStore,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum VectorStoreKind {
    Qdrant,
    Weaviate,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum KnowledgeSourceKind {
    LocalPath,
    RemotePath,
    Scripts,
    Tasks,
    Connections,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProviderHealthStatus {
    Unknown,
    Healthy,
    Degraded,
    Unhealthy,
    CircuitOpen,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum KnowledgeJobStatus {
    Pending,
    Running,
    Indexed,
    Degraded,
    Failed,
    Canceled,
}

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
pub struct ProviderProfileDto {
    pub id: String,
    pub name: String,
    pub kind: ProviderKind,
    pub base_url: String,
    pub default_model: String,
    pub default_embedding_model: String,
    pub enabled: bool,
    pub timeout_ms: u64,
    pub max_retries: u32,
    pub secret_ref: String,
    pub has_secret: bool,
    #[serde(default)]
    pub config: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderProfileInputDto {
    pub id: Option<String>,
    pub name: String,
    pub kind: ProviderKind,
    pub base_url: String,
    pub default_model: String,
    #[serde(default)]
    pub default_embedding_model: String,
    pub enabled: bool,
    pub timeout_ms: u64,
    pub max_retries: u32,
    pub api_key: Option<String>,
    #[serde(default)]
    pub config: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexConfigDto {
    pub provider_name: String,
    pub codex_home: String,
    pub config_path: String,
    pub auth_path: String,
    pub config_toml: String,
    pub auth_json: String,
    pub model: String,
    pub model_reasoning_effort: String,
    pub model_provider: String,
    pub base_url: String,
    pub wire_api: String,
    pub cli_path: String,
    pub cli_version: String,
    pub cli_available: bool,
    pub cli_error: String,
    pub has_openai_api_key: bool,
    pub has_anthropic_api_key: bool,
    pub load_error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexConfigInputDto {
    pub provider_name: String,
    pub config_toml: String,
    pub auth_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CodexRuntimePatchDto {
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub model_reasoning_effort: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteTargetRefDto {
    pub profile_id: String,
    pub priority: i64,
    #[serde(default)]
    pub model_override: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRouteDto {
    pub id: String,
    pub name: String,
    pub kind: RouteKind,
    #[serde(default)]
    pub entries: Vec<RouteTargetRefDto>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRouteInputDto {
    pub id: Option<String>,
    pub name: String,
    pub kind: RouteKind,
    #[serde(default)]
    pub entries: Vec<RouteTargetRefDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VectorStoreProfileDto {
    pub id: String,
    pub name: String,
    pub kind: VectorStoreKind,
    pub base_url: String,
    pub collection_name: String,
    pub enabled: bool,
    pub timeout_ms: u64,
    pub max_retries: u32,
    pub secret_ref: String,
    pub has_secret: bool,
    #[serde(default)]
    pub config: Value,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VectorStoreProfileInputDto {
    pub id: Option<String>,
    pub name: String,
    pub kind: VectorStoreKind,
    pub base_url: String,
    pub collection_name: String,
    pub enabled: bool,
    pub timeout_ms: u64,
    pub max_retries: u32,
    pub api_key: Option<String>,
    #[serde(default)]
    pub config: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderHealthDto {
    pub profile_id: String,
    pub status: ProviderHealthStatus,
    pub last_error: String,
    pub consecutive_failures: u32,
    pub circuit_open_until: Option<i64>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeSourceDto {
    pub id: String,
    pub name: String,
    pub kind: KnowledgeSourceKind,
    pub location: String,
    pub connection_id: Option<String>,
    pub session_id: Option<String>,
    pub enabled: bool,
    pub status: String,
    #[serde(default)]
    pub config: Value,
    pub last_indexed_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeSourceInputDto {
    pub id: Option<String>,
    pub name: String,
    pub kind: KnowledgeSourceKind,
    pub location: String,
    pub connection_id: Option<String>,
    pub session_id: Option<String>,
    pub enabled: bool,
    #[serde(default)]
    pub config: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestionJobDto {
    pub id: String,
    pub source_id: String,
    pub status: KnowledgeJobStatus,
    pub step: String,
    pub message: String,
    pub processed_documents: i64,
    pub processed_chunks: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeSearchHitDto {
    pub source_id: String,
    pub document_id: String,
    pub chunk_id: String,
    pub title: String,
    pub snippet: String,
    pub score: f64,
    #[serde(default)]
    pub citation: Value,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentRunDto {
    pub id: String,
    pub thread_id: String,
    pub status: AgentRunStatus,
    pub question: String,
    pub answer: String,
    pub error: String,
    #[serde(default)]
    pub page_context: Value,
    #[serde(default)]
    pub chat_options: ChatOptionsDto,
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
pub struct ExecutionPolicyDto {
    pub local_enabled: bool,
    pub remote_enabled: bool,
    #[serde(default)]
    pub allowed_local_roots: Vec<String>,
    #[serde(default)]
    pub env_allowlist: Vec<String>,
    pub default_timeout_ms: u64,
    pub max_parallelism: u32,
    pub max_output_bytes: u64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionPolicyInputDto {
    pub local_enabled: bool,
    pub remote_enabled: bool,
    #[serde(default)]
    pub allowed_local_roots: Vec<String>,
    #[serde(default)]
    pub env_allowlist: Vec<String>,
    pub default_timeout_ms: u64,
    pub max_parallelism: u32,
    pub max_output_bytes: u64,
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
    pub data: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChatOptionsDto {
    pub provider_id: Option<String>,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub reasoning_effort: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamStartRequestDto {
    pub thread_id: Option<String>,
    pub message: String,
    pub page_context: PageContextSnapshotDto,
    #[serde(default)]
    pub chat_options: ChatOptionsDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamRetryRequestDto {
    pub run_id: String,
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
#[serde(rename_all = "camelCase")]
pub struct AiRunEventDto {
    pub run_id: String,
    pub seq: u64,
    pub ts: i64,
    pub source: String,
    pub kind: String,
    #[serde(default)]
    pub raw: Value,
    #[serde(default)]
    pub normalized: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRunSnapshotDto {
    pub run: AgentRunDto,
    pub assistant_message: ChatMessageDto,
    #[serde(default)]
    pub steps: Vec<AgentStepDto>,
    #[serde(default)]
    pub tool_calls: Vec<ToolCallRecordDto>,
    pub last_seq: u64,
    #[serde(default)]
    pub buffered_events: Vec<AiRunEventDto>,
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

#[derive(Debug, Clone)]
pub struct RoutedChatResponse {
    pub provider_id: String,
    pub content: String,
    pub tool_calls: Vec<LlmToolCall>,
    pub used_fallback: bool,
}

#[derive(Debug, Clone)]
pub struct LlmToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
}

#[derive(Debug, Clone)]
pub enum RoutedChatStreamEvent {
    TextDelta(String),
    ToolCallDelta {
        index: usize,
        id: Option<String>,
        name: Option<String>,
        arguments_delta: String,
    },
    ToolCallFinished {
        index: usize,
        call: LlmToolCall,
    },
    Completed,
}

#[derive(Debug, Clone)]
pub struct KnowledgeChunkRecord {
    pub id: String,
    pub document_id: String,
    pub source_id: String,
    pub chunk_index: i64,
    pub title: String,
    pub content: String,
    pub metadata: Value,
}

#[derive(Debug, Clone)]
pub struct KnowledgeDocumentRecord {
    pub id: String,
    pub source_id: String,
    pub path: String,
    pub title: String,
    pub body_hash: String,
    pub metadata: Value,
    pub chunks: Vec<KnowledgeChunkRecord>,
}
