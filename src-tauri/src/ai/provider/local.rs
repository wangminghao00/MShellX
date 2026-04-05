use async_trait::async_trait;
use serde_json::Value;

use crate::ai::models::{ProviderChatRequest, ProviderProfileDto, ProviderStream};
use crate::errors::{AppError, Result};

use super::{normalize_base_url, ollama_wire, openai_compat, provider_secret, AiProvider};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LocalTransport {
    Auto,
    Ollama,
    OpenAiCompatible,
}

#[derive(Clone, Default)]
pub struct LocalProvider {
    client: reqwest::Client,
}

impl LocalProvider {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }

    pub async fn resolve_transport(&self, profile: &ProviderProfileDto) -> Result<LocalTransport> {
        let configured = transport_from_config(&profile.config);
        if configured != LocalTransport::Auto {
            return Ok(configured);
        }

        let base_url = normalize_base_url(&profile.base_url, "http://127.0.0.1:11434");
        if probe_ollama(&self.client, &base_url).await {
            return Ok(LocalTransport::Ollama);
        }
        if probe_openai_compatible(&self.client, &base_url).await {
            return Ok(LocalTransport::OpenAiCompatible);
        }
        Err(AppError::Other(format!(
            "Local provider `{}` did not respond as Ollama or OpenAI-compatible",
            profile.name
        )))
    }

    pub async fn embed(
        &self,
        profile: &ProviderProfileDto,
        inputs: &[String],
    ) -> Result<Vec<Vec<f32>>> {
        let model = profile.default_embedding_model.trim();
        if model.is_empty() {
            return Err(AppError::Other(format!(
                "Local provider `{}` is missing a default embedding model",
                profile.name
            )));
        }

        let base_url = normalize_base_url(&profile.base_url, "http://127.0.0.1:11434");
        match self.resolve_transport(profile).await? {
            LocalTransport::Ollama => {
                ollama_wire::embed(&self.client, &base_url, model, inputs).await
            }
            LocalTransport::OpenAiCompatible | LocalTransport::Auto => {
                let secret = provider_secret(profile)?;
                openai_compat::embed(&self.client, &base_url, secret.as_deref(), model, inputs)
                    .await
            }
        }
    }
}

#[async_trait]
impl AiProvider for LocalProvider {
    async fn stream_chat(
        &self,
        profile: &ProviderProfileDto,
        request: ProviderChatRequest,
    ) -> Result<ProviderStream> {
        let base_url = normalize_base_url(&profile.base_url, "http://127.0.0.1:11434");
        match self.resolve_transport(profile).await? {
            LocalTransport::Ollama => {
                ollama_wire::stream_chat(self.client.clone(), base_url, request).await
            }
            LocalTransport::OpenAiCompatible | LocalTransport::Auto => {
                let secret = provider_secret(profile)?;
                openai_compat::stream_chat(self.client.clone(), base_url, secret, request).await
            }
        }
    }
}

fn transport_from_config(config: &Value) -> LocalTransport {
    match config
        .get("transport")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("auto")
    {
        "ollama" => LocalTransport::Ollama,
        "openaiCompatible" => LocalTransport::OpenAiCompatible,
        _ => LocalTransport::Auto,
    }
}

async fn probe_ollama(client: &reqwest::Client, base_url: &str) -> bool {
    client
        .get(format!("{}/api/tags", base_url.trim_end_matches('/')))
        .send()
        .await
        .map(|response| response.status().is_success())
        .unwrap_or(false)
}

async fn probe_openai_compatible(client: &reqwest::Client, base_url: &str) -> bool {
    client
        .get(format!("{}/v1/models", base_url.trim_end_matches('/')))
        .send()
        .await
        .map(|response| response.status().is_success())
        .unwrap_or(false)
}
