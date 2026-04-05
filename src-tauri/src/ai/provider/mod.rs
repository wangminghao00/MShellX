use async_trait::async_trait;

use crate::ai::models::{ProviderChatRequest, ProviderProfileDto, ProviderStream};
use crate::ai::secrets;
use crate::errors::Result;

pub mod claude_code;
pub mod codex;
pub mod codex_app_server;
pub mod codex_cli;
pub mod codex_events;
pub mod local;
pub mod ollama_wire;
pub mod openai_compat;

#[async_trait]
pub trait AiProvider: Send + Sync {
    async fn stream_chat(
        &self,
        profile: &ProviderProfileDto,
        request: ProviderChatRequest,
    ) -> Result<ProviderStream>;
}

pub fn normalize_base_url(value: &str, fallback: &str) -> String {
    let normalized = value.trim().trim_end_matches('/').to_string();
    if normalized.is_empty() {
        fallback.to_string()
    } else {
        normalized
    }
}

pub fn provider_secret(profile: &ProviderProfileDto) -> Result<Option<String>> {
    if profile.secret_ref.trim().is_empty() {
        Ok(None)
    } else {
        secrets::get_secret(&profile.secret_ref)
    }
}
