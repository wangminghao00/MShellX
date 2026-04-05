use async_trait::async_trait;

use crate::ai::rag::{Embedder, EmbedderService, QdrantVectorStore, VectorStore};
use crate::ai::repo::{knowledge_repo, provider_repo};
use crate::errors::Result;

#[async_trait]
pub trait Retriever: Clone + Send + Sync + 'static {
    async fn retrieve(&self, query: &str, top_k: usize) -> Result<Option<String>>;
}

#[derive(Clone)]
pub struct RetrieverService {
    embedder: EmbedderService,
    vector_store: QdrantVectorStore,
}

impl RetrieverService {
    pub fn new(embedder: EmbedderService, vector_store: QdrantVectorStore) -> Self {
        Self {
            embedder,
            vector_store,
        }
    }
}

#[async_trait]
impl Retriever for RetrieverService {
    async fn retrieve(&self, query: &str, top_k: usize) -> Result<Option<String>> {
        if top_k == 0 || query.trim().is_empty() {
            return Ok(None);
        }
        if !knowledge_repo::list_sources()?
            .into_iter()
            .any(|source| source.enabled)
        {
            return Ok(None);
        }
        let Some(profile) = provider_repo::enabled_vector_store_profile()? else {
            return Ok(None);
        };
        let Some(vector) = self.embedder.embed(query).await? else {
            return Ok(None);
        };
        let hits = self.vector_store.search(&profile, vector, top_k).await?;
        if hits.is_empty() {
            return Ok(None);
        }

        let context = hits
            .into_iter()
            .enumerate()
            .map(|(index, hit)| {
                let title = hit.payload["title"].as_str().unwrap_or("Context");
                let content = hit.payload["content"].as_str().unwrap_or_default();
                format!("[{}] {}\n{}", index + 1, title, content.trim())
            })
            .collect::<Vec<_>>()
            .join("\n\n");

        if context.trim().is_empty() {
            Ok(None)
        } else {
            Ok(Some(context))
        }
    }
}
