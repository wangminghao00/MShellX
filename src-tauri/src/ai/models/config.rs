use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ProviderKind {
    Codex,
    ClaudeCode,
    Local,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum VectorStoreKind {
    Qdrant,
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
pub struct CodexConfigDto {
    pub provider_name: String,
    pub codex_home: String,
    pub config_path: String,
    pub auth_path: String,
    pub config_toml: String,
    pub auth_json: String,
    pub cli_path: String,
    pub cli_version: String,
    pub cli_available: bool,
    pub model: String,
    #[serde(default)]
    pub model_options: Vec<String>,
    pub model_provider: String,
    pub model_reasoning_effort: String,
    pub default_profile: String,
    pub sandbox_mode: String,
    pub approval_policy: String,
    pub auth_configured: bool,
    pub load_error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexConfigInputDto {
    pub provider_name: String,
    pub config_toml: String,
    pub auth_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexConfigFormPatchDto {
    pub provider_name: String,
    pub model: String,
    pub model_reasoning_effort: String,
    pub sandbox_mode: String,
    pub approval_policy: String,
    pub profile: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodexConfigTomlPatchInputDto {
    pub config_toml: String,
    pub form_patch: CodexConfigFormPatchDto,
}
