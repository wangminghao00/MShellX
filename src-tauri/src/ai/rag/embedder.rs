use std::sync::Arc;

use async_trait::async_trait;

use crate::ai::models::ProviderKind;
use crate::ai::provider::local::LocalProvider;
use crate::ai::repo::provider_repo;
use crate::errors::Result;

#[async_trait]
pub trait Embedder: Clone + Send + Sync + 'static {
    async fn embed(&self, input: &str) -> Result<Option<Vec<f32>>>;
    async fn embed_many(&self, inputs: &[String]) -> Result<Option<Vec<Vec<f32>>>>;
}

#[derive(Clone)]
pub struct EmbedderService {
    local: Arc<LocalProvider>,
}

impl EmbedderService {
    pub fn new(local: Arc<LocalProvider>) -> Self {
        Self { local }
    }

    fn resolve_local_profile(&self) -> Result<Option<crate::ai::models::ProviderProfileDto>> {
        for profile in provider_repo::enabled_provider_profiles()? {
            if profile.kind == ProviderKind::Local
                && !profile.default_embedding_model.trim().is_empty()
            {
                return Ok(Some(profile));
            }
        }
        Ok(None)
    }
}

#[async_trait]
impl Embedder for EmbedderService {
    async fn embed(&self, input: &str) -> Result<Option<Vec<f32>>> {
        let values = self.embed_many(&[input.to_string()]).await?;
        Ok(values.and_then(|mut items| items.drain(..).next()))
    }

    async fn embed_many(&self, inputs: &[String]) -> Result<Option<Vec<Vec<f32>>>> {
        let Some(profile) = self.resolve_local_profile()? else {
            return Ok(None);
        };
        self.local.embed(&profile, inputs).await.map(Some)
    }
}
