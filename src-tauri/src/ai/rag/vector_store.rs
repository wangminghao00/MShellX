use async_trait::async_trait;
use reqwest::header::{HeaderMap, HeaderValue, CONTENT_TYPE};
use serde_json::{json, Value};

use crate::ai::models::VectorStoreProfileDto;
use crate::ai::secrets;
use crate::errors::{AppError, Result};

#[derive(Debug, Clone)]
pub struct VectorPoint {
    pub id: String,
    pub vector: Vec<f32>,
    pub payload: Value,
}

#[derive(Debug, Clone)]
pub struct VectorSearchHit {
    pub id: String,
    pub score: f64,
    pub payload: Value,
}

#[async_trait]
pub trait VectorStore: Clone + Send + Sync + 'static {
    async fn search(
        &self,
        profile: &VectorStoreProfileDto,
        vector: Vec<f32>,
        limit: usize,
    ) -> Result<Vec<VectorSearchHit>>;

    async fn replace_source_points(
        &self,
        profile: &VectorStoreProfileDto,
        source_id: &str,
        points: &[VectorPoint],
    ) -> Result<()>;
}

#[derive(Clone)]
pub struct QdrantVectorStore {
    client: reqwest::Client,
}

impl QdrantVectorStore {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }
}

#[async_trait]
impl VectorStore for QdrantVectorStore {
    async fn search(
        &self,
        profile: &VectorStoreProfileDto,
        vector: Vec<f32>,
        limit: usize,
    ) -> Result<Vec<VectorSearchHit>> {
        let url = format!(
            "{}/collections/{}/points/search",
            normalize_base_url(&profile.base_url),
            profile.collection_name.trim()
        );
        let response = self
            .client
            .post(url)
            .headers(headers(profile)?)
            .json(&json!({
                "vector": vector,
                "limit": limit,
                "with_payload": true,
            }))
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Qdrant search failed: {error}")))?;
        if !response.status().is_success() {
            return Err(AppError::Other(format!(
                "Qdrant search returned {}",
                response.status()
            )));
        }
        let value = response.json::<Value>().await.map_err(|error| {
            AppError::InvalidPayload(format!("Decode Qdrant search failed: {error}"))
        })?;
        Ok(value["result"]
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|item| VectorSearchHit {
                id: item["id"].to_string().trim_matches('"').to_string(),
                score: item["score"].as_f64().unwrap_or_default(),
                payload: item["payload"].clone(),
            })
            .collect())
    }

    async fn replace_source_points(
        &self,
        profile: &VectorStoreProfileDto,
        source_id: &str,
        points: &[VectorPoint],
    ) -> Result<()> {
        if points.is_empty() {
            return Ok(());
        }
        self.ensure_collection(profile, points[0].vector.len())
            .await?;
        self.delete_source(profile, source_id).await?;

        let url = format!(
            "{}/collections/{}/points?wait=true",
            normalize_base_url(&profile.base_url),
            profile.collection_name.trim()
        );
        let payload = json!({
            "points": points.iter().map(|point| {
                json!({
                    "id": point.id,
                    "vector": point.vector,
                    "payload": point.payload,
                })
            }).collect::<Vec<_>>(),
        });
        let response = self
            .client
            .put(url)
            .headers(headers(profile)?)
            .json(&payload)
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Qdrant upsert failed: {error}")))?;
        if !response.status().is_success() {
            return Err(AppError::Other(format!(
                "Qdrant upsert returned {}",
                response.status()
            )));
        }
        Ok(())
    }
}

impl QdrantVectorStore {
    async fn ensure_collection(
        &self,
        profile: &VectorStoreProfileDto,
        vector_size: usize,
    ) -> Result<()> {
        let get_url = format!(
            "{}/collections/{}",
            normalize_base_url(&profile.base_url),
            profile.collection_name.trim()
        );
        let existing = self
            .client
            .get(&get_url)
            .headers(headers(profile)?)
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Qdrant collection probe failed: {error}")))?;
        if existing.status().is_success() {
            return Ok(());
        }

        let response = self
            .client
            .put(get_url)
            .headers(headers(profile)?)
            .json(&json!({
                "vectors": {
                    "size": vector_size,
                    "distance": "Cosine",
                }
            }))
            .send()
            .await
            .map_err(|error| {
                AppError::Other(format!("Create Qdrant collection failed: {error}"))
            })?;
        if !response.status().is_success() {
            return Err(AppError::Other(format!(
                "Create Qdrant collection returned {}",
                response.status()
            )));
        }
        Ok(())
    }

    async fn delete_source(&self, profile: &VectorStoreProfileDto, source_id: &str) -> Result<()> {
        let url = format!(
            "{}/collections/{}/points/delete?wait=true",
            normalize_base_url(&profile.base_url),
            profile.collection_name.trim()
        );
        let response = self
            .client
            .post(url)
            .headers(headers(profile)?)
            .json(&json!({
                "filter": {
                    "must": [
                        {
                            "key": "source_id",
                            "match": { "value": source_id }
                        }
                    ]
                }
            }))
            .send()
            .await
            .map_err(|error| {
                AppError::Other(format!("Delete Qdrant source points failed: {error}"))
            })?;
        if !response.status().is_success() {
            return Err(AppError::Other(format!(
                "Delete Qdrant source points returned {}",
                response.status()
            )));
        }
        Ok(())
    }
}

fn headers(profile: &VectorStoreProfileDto) -> Result<HeaderMap> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if !profile.secret_ref.trim().is_empty() {
        if let Some(secret) = secrets::get_secret(&profile.secret_ref)? {
            headers.insert(
                "api-key",
                HeaderValue::from_str(secret.trim()).map_err(|error| {
                    AppError::Other(format!("Build Qdrant header failed: {error}"))
                })?,
            );
        }
    }
    Ok(headers)
}

fn normalize_base_url(value: &str) -> String {
    let trimmed = value.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        "http://127.0.0.1:6333".to_string()
    } else {
        trimmed.to_string()
    }
}
