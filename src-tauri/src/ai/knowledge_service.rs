use std::collections::HashSet;
use std::path::{Path, PathBuf};

use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::application::{
    ConnectionsApplicationService, RemoteFileSystemApplicationService,
    RuntimeSessionsApplicationService, SchedulerApplicationService,
};
use crate::errors::{AppError, Result};
use crate::services::scripts;

use super::provider_router::ProviderRouter;
use super::secrets;
use super::storage;
use super::types::{
    IngestionJobDto, KnowledgeChunkRecord, KnowledgeDocumentRecord, KnowledgeSearchHitDto,
    KnowledgeSourceDto, KnowledgeSourceInputDto, ModelRouteDto, RouteKind, VectorStoreKind,
    VectorStoreProfileDto, VectorStoreProfileInputDto,
};

const MAX_INDEX_FILE_BYTES: usize = 512 * 1024;
const MAX_INDEX_DOCUMENTS: usize = 400;
const CHUNK_SIZE: usize = 1200;
const CHUNK_OVERLAP: usize = 180;

#[derive(Clone)]
pub struct KnowledgeService {
    provider_router: ProviderRouter,
    connections: ConnectionsApplicationService,
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
    scheduler: SchedulerApplicationService,
    http: reqwest::Client,
}

impl KnowledgeService {
    pub fn new(
        provider_router: ProviderRouter,
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
    ) -> Result<Self> {
        let http = reqwest::Client::builder()
            .build()
            .map_err(|error| AppError::Other(format!("Create knowledge HTTP client failed: {error}")))?;
        Ok(Self {
            provider_router,
            connections,
            runtime_sessions,
            remote_fs,
            scheduler,
            http,
        })
    }

    pub fn list_vector_store_profiles(&self) -> Result<Vec<VectorStoreProfileDto>> {
        storage::list_vector_store_profiles()
    }

    pub fn get_vector_store_profile(&self, profile_id: &str) -> Result<Option<VectorStoreProfileDto>> {
        storage::get_vector_store_profile(profile_id)
    }

    pub fn upsert_vector_store_profile(
        &self,
        input: VectorStoreProfileInputDto,
    ) -> Result<VectorStoreProfileDto> {
        storage::upsert_vector_store_profile(input)
    }

    pub fn delete_vector_store_profile(&self, profile_id: &str) -> Result<()> {
        storage::delete_vector_store_profile(profile_id)
    }

    pub fn list_sources(&self) -> Result<Vec<KnowledgeSourceDto>> {
        storage::list_knowledge_sources()
    }

    pub fn get_source(&self, source_id: &str) -> Result<Option<KnowledgeSourceDto>> {
        storage::get_knowledge_source(source_id)
    }

    pub fn upsert_source(&self, input: KnowledgeSourceInputDto) -> Result<KnowledgeSourceDto> {
        storage::upsert_knowledge_source(input)
    }

    pub fn delete_source(&self, source_id: &str) -> Result<()> {
        storage::delete_knowledge_source(source_id)
    }

    pub fn get_job(&self, job_id: &str) -> Result<Option<IngestionJobDto>> {
        storage::get_ingestion_job(job_id)
    }

    pub async fn sync_source(&self, source_id: &str) -> Result<IngestionJobDto> {
        let source = storage::get_knowledge_source(source_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown knowledge source: {source_id}")))?;
        let mut job = storage::new_ingestion_job(source.id.clone());
        self.prepare_job_start(&source, &mut job, "Starting knowledge import")?;
        let result = self.sync_source_inner(&source, &mut job).await;
        self.finish_job(&source, job, result)
    }

    pub async fn search(&self, query: &str, limit: usize) -> Result<Vec<KnowledgeSearchHitDto>> {
        let mut hits = storage::search_knowledge(query, limit)?;
        if hits.len() >= limit {
            hits.truncate(limit);
            return Ok(hits);
        }

        if let Ok(vector_hits) = self.search_vector_store(query, limit).await {
            let mut seen = hits
                .iter()
                .map(|item| item.chunk_id.clone())
                .collect::<HashSet<_>>();
            for hit in vector_hits {
                if seen.insert(hit.chunk_id.clone()) {
                    hits.push(hit);
                }
            }
            hits.sort_by(|left, right| {
                right
                    .score
                    .partial_cmp(&left.score)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
            hits.truncate(limit);
        }

        Ok(hits)
    }

    pub async fn resume_incomplete_jobs(&self) {
        if let Ok(jobs) = storage::list_recoverable_ingestion_jobs() {
            for job in jobs {
                let service = self.clone();
                tokio::spawn(async move {
                    let _ = service.resume_job(job).await;
                });
            }
        }
    }

    async fn resume_job(&self, mut job: IngestionJobDto) -> Result<IngestionJobDto> {
        let Some(source) = storage::get_knowledge_source(&job.source_id)? else {
            job.status = super::types::KnowledgeJobStatus::Failed;
            job.step = "failed".to_string();
            job.message = format!(
                "Knowledge source {} was removed before the job could resume.",
                job.source_id
            );
            job.updated_at = crate::utils::unix_timestamp_ms() as i64;
            storage::upsert_ingestion_job(&job)?;
            return Err(AppError::Other(job.message.clone()));
        };
        self.prepare_job_start(&source, &mut job, "Resuming knowledge import after daemon restart")?;
        let result = self.sync_source_inner(&source, &mut job).await;
        self.finish_job(&source, job, result)
    }

    fn prepare_job_start(
        &self,
        source: &KnowledgeSourceDto,
        job: &mut IngestionJobDto,
        message: &str,
    ) -> Result<()> {
        job.status = super::types::KnowledgeJobStatus::Running;
        job.step = "discover".to_string();
        job.message = message.to_string();
        job.updated_at = crate::utils::unix_timestamp_ms() as i64;
        storage::upsert_ingestion_job(job)?;
        storage::update_knowledge_source_state(&source.id, "indexing", None)?;
        Ok(())
    }

    fn finish_job(
        &self,
        source: &KnowledgeSourceDto,
        mut job: IngestionJobDto,
        result: Result<()>,
    ) -> Result<IngestionJobDto> {
        match result {
            Ok(()) => {
                let degraded = job.status == super::types::KnowledgeJobStatus::Degraded;
                job.status = if degraded {
                    super::types::KnowledgeJobStatus::Degraded
                } else {
                    super::types::KnowledgeJobStatus::Indexed
                };
                job.step = if degraded {
                    "degraded".to_string()
                } else {
                    "indexed".to_string()
                };
                if !degraded {
                    job.message = format!(
                        "Indexed {} documents and {} chunks",
                        job.processed_documents, job.processed_chunks
                    );
                }
                job.updated_at = crate::utils::unix_timestamp_ms() as i64;
                storage::upsert_ingestion_job(&job)?;
                storage::update_knowledge_source_state(
                    &source.id,
                    if degraded { "degraded" } else { "indexed" },
                    Some(job.updated_at),
                )?;
                Ok(job)
            }
            Err(error) => {
                job.status = super::types::KnowledgeJobStatus::Failed;
                job.step = "failed".to_string();
                job.message = error.to_string();
                job.updated_at = crate::utils::unix_timestamp_ms() as i64;
                storage::upsert_ingestion_job(&job)?;
                storage::update_knowledge_source_state(&source.id, "failed", None)?;
                Err(error)
            }
        }
    }

    async fn sync_source_inner(
        &self,
        source: &KnowledgeSourceDto,
        job: &mut IngestionJobDto,
    ) -> Result<()> {
        job.step = "snapshot".to_string();
        job.message = "Collecting source snapshot".to_string();
        job.updated_at = crate::utils::unix_timestamp_ms() as i64;
        storage::upsert_ingestion_job(job)?;

        let documents = self.load_source_documents(source).await?;
        job.processed_documents = documents.len() as i64;

        job.step = "chunk".to_string();
        job.message = "Chunking source content".to_string();
        job.updated_at = crate::utils::unix_timestamp_ms() as i64;
        storage::upsert_ingestion_job(job)?;

        let chunk_count = documents.iter().map(|item| item.chunks.len()).sum::<usize>();
        job.processed_chunks = chunk_count as i64;

        storage::replace_source_documents(&source.id, &documents)?;

        job.step = "vector-upsert".to_string();
        job.message = "Syncing vector store".to_string();
        job.updated_at = crate::utils::unix_timestamp_ms() as i64;
        storage::upsert_ingestion_job(job)?;

        if let Err(error) = self.sync_vector_store(source, &documents).await {
            log::warn!("Knowledge vector sync degraded for source {}: {}", source.id, error);
            job.status = super::types::KnowledgeJobStatus::Degraded;
            job.message = format!("Indexed locally; vector sync degraded: {error}");
        }

        Ok(())
    }

    async fn load_source_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let mut documents = match source.kind {
            super::types::KnowledgeSourceKind::LocalPath => {
                load_local_documents(&source.location, &source.id)?
            }
            super::types::KnowledgeSourceKind::Scripts => load_script_documents(&source.id)?,
            super::types::KnowledgeSourceKind::Tasks => {
                load_task_documents(&self.scheduler, &source.id)?
            }
            super::types::KnowledgeSourceKind::Connections => {
                load_connection_documents(&self.connections, &source.id)?
            }
            super::types::KnowledgeSourceKind::RemotePath => {
                self.load_remote_documents(source).await?
            }
        };
        documents.truncate(MAX_INDEX_DOCUMENTS);
        Ok(documents)
    }

    async fn load_remote_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let (session_id, ephemeral) = if let Some(session_id) = source
            .session_id
            .clone()
            .filter(|value| !value.trim().is_empty())
        {
            (session_id, false)
        } else if let Some(connection_id) = source
            .connection_id
            .clone()
            .filter(|value| !value.trim().is_empty())
        {
            let descriptor = self.runtime_sessions.open_connection(&connection_id).await?;
            (descriptor.session_id, true)
        } else {
            return Err(AppError::Other(
                "Remote knowledge source requires session_id or connection_id".to_string(),
            ));
        };

        let result = load_remote_documents(
            &self.remote_fs,
            &session_id,
            &source.location,
            &source.id,
        )
        .await;

        if ephemeral {
            let _ = self.runtime_sessions.close(&session_id).await;
        }
        result
    }

    async fn sync_vector_store(
        &self,
        _source: &KnowledgeSourceDto,
        documents: &[KnowledgeDocumentRecord],
    ) -> Result<()> {
        let Some(route) = self.resolve_vector_store_route()? else {
            return Ok(());
        };
        let chunks = documents
            .iter()
            .flat_map(|item| item.chunks.iter())
            .collect::<Vec<_>>();
        if chunks.is_empty() {
            return Ok(());
        }
        let vectors = self
            .provider_router
            .embed(None, &chunks.iter().map(|item| item.content.clone()).collect::<Vec<_>>())
            .await?;

        let mut attempted = 0_usize;
        let mut last_error = None;
        for entry in route.entries {
            let Some(profile) = storage::get_vector_store_profile(&entry.profile_id)? else {
                continue;
            };
            if !profile.enabled {
                continue;
            }
            attempted += 1;
            let result = match profile.kind {
                VectorStoreKind::Qdrant => self.qdrant_upsert(&profile, &chunks, &vectors).await,
                VectorStoreKind::Weaviate => {
                    self.weaviate_upsert(&profile, &chunks, &vectors).await
                }
            };
            match result {
                Ok(()) => return Ok(()),
                Err(error) => last_error = Some(format!("{}: {}", profile.name, error)),
            }
        }

        if attempted == 0 {
            return Ok(());
        }

        Err(AppError::Other(format!(
            "All vector store targets failed: {}",
            last_error.unwrap_or_else(|| "unknown error".to_string())
        )))
    }

    async fn search_vector_store(
        &self,
        query: &str,
        limit: usize,
    ) -> Result<Vec<KnowledgeSearchHitDto>> {
        let Some(route) = self.resolve_vector_store_route()? else {
            return Ok(Vec::new());
        };
        let vectors = self.provider_router.embed(None, &[query.to_string()]).await?;
        let query_vector = vectors.into_iter().next().ok_or_else(|| {
            AppError::Other("Embedding route returned no vector for knowledge search".to_string())
        })?;

        let mut attempted = 0_usize;
        let mut last_error = None;
        for entry in route.entries {
            let Some(profile) = storage::get_vector_store_profile(&entry.profile_id)? else {
                continue;
            };
            if !profile.enabled {
                continue;
            }
            attempted += 1;
            let result = match profile.kind {
                VectorStoreKind::Qdrant => self.qdrant_search(&profile, &query_vector, limit).await,
                VectorStoreKind::Weaviate => {
                    self.weaviate_search(&profile, &query_vector, limit).await
                }
            };
            match result {
                Ok(items) => return Ok(items),
                Err(error) => last_error = Some(format!("{}: {}", profile.name, error)),
            }
        }

        if attempted == 0 {
            return Ok(Vec::new());
        }

        Err(AppError::Other(format!(
            "All vector store searches failed: {}",
            last_error.unwrap_or_else(|| "unknown error".to_string())
        )))
    }

    fn resolve_vector_store_route(&self) -> Result<Option<ModelRouteDto>> {
        Ok(storage::list_model_routes()?
            .into_iter()
            .find(|route| route.kind == RouteKind::VectorStore))
    }

    async fn qdrant_upsert(
        &self,
        profile: &VectorStoreProfileDto,
        chunks: &[&KnowledgeChunkRecord],
        vectors: &[Vec<f32>],
    ) -> Result<()> {
        let url = format!(
            "{}/collections/{}/points?wait=true",
            profile.base_url.trim_end_matches('/'),
            profile.collection_name
        );
        let points = chunks
            .iter()
            .zip(vectors.iter())
            .map(|(chunk, vector)| {
                json!({
                    "id": chunk.id,
                    "vector": vector,
                    "payload": {
                        "chunkId": chunk.id,
                        "documentId": chunk.document_id,
                        "sourceId": chunk.source_id,
                        "title": chunk.title,
                        "content": chunk.content,
                        "metadata": chunk.metadata,
                    }
                })
            })
            .collect::<Vec<_>>();
        let payload = json!({ "points": points });
        let response = self
            .http
            .put(url)
            .headers(vector_store_headers(profile)?)
            .json(&payload)
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Qdrant upsert failed: {error}")))?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(AppError::Other(format!(
                "Qdrant upsert returned status {}",
                response.status()
            )))
        }
    }

    async fn qdrant_search(
        &self,
        profile: &VectorStoreProfileDto,
        vector: &[f32],
        limit: usize,
    ) -> Result<Vec<KnowledgeSearchHitDto>> {
        let url = format!(
            "{}/collections/{}/points/search",
            profile.base_url.trim_end_matches('/'),
            profile.collection_name
        );
        let payload = json!({
            "vector": vector,
            "limit": limit,
            "with_payload": true,
        });
        let value: Value = self
            .http
            .post(url)
            .headers(vector_store_headers(profile)?)
            .json(&payload)
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Qdrant search failed: {error}")))?
            .json()
            .await
            .map_err(|error| AppError::InvalidPayload(format!("Decode Qdrant search failed: {error}")))?;

        let items = value["result"].as_array().cloned().unwrap_or_default();
        Ok(items
            .iter()
            .map(|item| KnowledgeSearchHitDto {
                source_id: item["payload"]["sourceId"].as_str().unwrap_or_default().to_string(),
                document_id: item["payload"]["documentId"].as_str().unwrap_or_default().to_string(),
                chunk_id: item["payload"]["chunkId"].as_str().unwrap_or_default().to_string(),
                title: item["payload"]["title"].as_str().unwrap_or_default().to_string(),
                snippet: item["payload"]["content"]
                    .as_str()
                    .unwrap_or_default()
                    .chars()
                    .take(280)
                    .collect(),
                score: item["score"].as_f64().unwrap_or_default(),
                citation: item["payload"]["metadata"].clone(),
            })
            .collect())
    }

    async fn weaviate_upsert(
        &self,
        profile: &VectorStoreProfileDto,
        chunks: &[&KnowledgeChunkRecord],
        vectors: &[Vec<f32>],
    ) -> Result<()> {
        self.ensure_weaviate_class(profile).await?;
        let url = format!("{}/v1/batch/objects", profile.base_url.trim_end_matches('/'));
        let objects = chunks
            .iter()
            .zip(vectors.iter())
            .map(|(chunk, vector)| {
                json!({
                    "class": profile.collection_name,
                    "id": chunk.id,
                    "vector": vector,
                    "properties": {
                        "chunkId": chunk.id,
                        "documentId": chunk.document_id,
                        "sourceId": chunk.source_id,
                        "title": chunk.title,
                        "content": chunk.content,
                        "path": chunk.metadata["path"].as_str().unwrap_or_default(),
                        "metadataJson": chunk.metadata.to_string(),
                    }
                })
            })
            .collect::<Vec<_>>();
        let response = self
            .http
            .post(url)
            .headers(vector_store_headers(profile)?)
            .json(&json!({ "objects": objects }))
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Weaviate upsert failed: {error}")))?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(AppError::Other(format!(
                "Weaviate upsert returned status {}",
                response.status()
            )))
        }
    }

    async fn weaviate_search(
        &self,
        profile: &VectorStoreProfileDto,
        vector: &[f32],
        limit: usize,
    ) -> Result<Vec<KnowledgeSearchHitDto>> {
        let url = format!("{}/v1/graphql", profile.base_url.trim_end_matches('/'));
        let vector_text = vector
            .iter()
            .map(|value| value.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let query = format!(
            "{{ Get {{ {}(limit:{limit}, nearVector:{{vector:[{vector_text}]}}) {{ chunkId documentId sourceId title content path metadataJson _additional {{ id distance }} }} }} }}",
            profile.collection_name
        );
        let value: Value = self
            .http
            .post(url)
            .headers(vector_store_headers(profile)?)
            .json(&json!({ "query": query }))
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Weaviate search failed: {error}")))?
            .json()
            .await
            .map_err(|error| AppError::InvalidPayload(format!("Decode Weaviate search failed: {error}")))?;

        let items = value["data"]["Get"][&profile.collection_name]
            .as_array()
            .cloned()
            .unwrap_or_default();
        Ok(items
            .iter()
            .map(|item| KnowledgeSearchHitDto {
                source_id: item["sourceId"].as_str().unwrap_or_default().to_string(),
                document_id: item["documentId"].as_str().unwrap_or_default().to_string(),
                chunk_id: item["chunkId"].as_str().unwrap_or_default().to_string(),
                title: item["title"].as_str().unwrap_or_default().to_string(),
                snippet: item["content"]
                    .as_str()
                    .unwrap_or_default()
                    .chars()
                    .take(280)
                    .collect(),
                score: 1.0 - item["_additional"]["distance"].as_f64().unwrap_or(1.0),
                citation: serde_json::from_str(item["metadataJson"].as_str().unwrap_or("{}"))
                    .unwrap_or(Value::Null),
            })
            .collect())
    }

    async fn ensure_weaviate_class(&self, profile: &VectorStoreProfileDto) -> Result<()> {
        let url = format!("{}/v1/schema", profile.base_url.trim_end_matches('/'));
        let payload = json!({
            "class": profile.collection_name,
            "vectorizer": "none",
            "properties": [
                { "name": "chunkId", "dataType": ["text"] },
                { "name": "documentId", "dataType": ["text"] },
                { "name": "sourceId", "dataType": ["text"] },
                { "name": "title", "dataType": ["text"] },
                { "name": "content", "dataType": ["text"] },
                { "name": "path", "dataType": ["text"] },
                { "name": "metadataJson", "dataType": ["text"] }
            ]
        });
        let response = self
            .http
            .post(url)
            .headers(vector_store_headers(profile)?)
            .json(&payload)
            .send()
            .await
            .map_err(|error| AppError::Other(format!("Weaviate schema ensure failed: {error}")))?;
        if response.status().is_success() || response.status().as_u16() == 422 {
            Ok(())
        } else {
            Err(AppError::Other(format!(
                "Weaviate schema ensure returned status {}",
                response.status()
            )))
        }
    }
}

fn load_local_documents(root: &str, source_id: &str) -> Result<Vec<KnowledgeDocumentRecord>> {
    let path = PathBuf::from(root);
    if !path.exists() {
        return Err(AppError::Other(format!(
            "Local knowledge source path does not exist: {}",
            path.display()
        )));
    }
    let mut files = Vec::new();
    collect_local_files(&path, &mut files)?;
    build_documents_from_local_files(source_id, &files)
}

fn collect_local_files(path: &Path, files: &mut Vec<PathBuf>) -> Result<()> {
    if files.len() >= MAX_INDEX_DOCUMENTS {
        return Ok(());
    }
    let metadata = std::fs::metadata(path)
        .map_err(|error| AppError::Other(format!("Read local knowledge metadata failed: {error}")))?;
    if metadata.is_file() {
        if is_supported_text_file(path) && metadata.len() as usize <= MAX_INDEX_FILE_BYTES {
            files.push(path.to_path_buf());
        }
        return Ok(());
    }

    let entries = std::fs::read_dir(path)
        .map_err(|error| AppError::Other(format!("Read local knowledge directory failed: {error}")))?;
    for entry in entries {
        let entry = entry
            .map_err(|error| AppError::Other(format!("Read local knowledge entry failed: {error}")))?;
        collect_local_files(&entry.path(), files)?;
        if files.len() >= MAX_INDEX_DOCUMENTS {
            break;
        }
    }
    Ok(())
}

fn build_documents_from_local_files(
    source_id: &str,
    files: &[PathBuf],
) -> Result<Vec<KnowledgeDocumentRecord>> {
    files
        .iter()
        .map(|path| {
            let content = std::fs::read_to_string(path).map_err(|error| {
                AppError::Other(format!(
                    "Read local knowledge file `{}` failed: {error}",
                    path.display()
                ))
            })?;
            build_document(
                source_id,
                path.to_string_lossy().as_ref(),
                path.file_name().and_then(|name| name.to_str()).unwrap_or("document"),
                &content,
            )
        })
        .collect()
}

fn load_script_documents(source_id: &str) -> Result<Vec<KnowledgeDocumentRecord>> {
    scripts::list_scripts()?
        .into_iter()
        .map(|record| {
            build_document(
                source_id,
                &format!("scripts/{}.json", record.id),
                &record.name,
                &json!({
                    "id": record.id,
                    "name": record.name,
                    "type": record.r#type,
                    "commands": record.commands,
                    "createdAt": record.created_at,
                    "updatedAt": record.updated_at,
                })
                .to_string(),
            )
        })
        .collect()
}

fn load_task_documents(
    scheduler: &SchedulerApplicationService,
    source_id: &str,
) -> Result<Vec<KnowledgeDocumentRecord>> {
    scheduler
        .list_tasks()
        .into_iter()
        .map(|task| {
            build_document(
                source_id,
                &format!("tasks/{}.json", task.id),
                &task.name,
                &json!({
                    "id": task.id,
                    "name": task.name,
                    "connectionId": task.connection_id,
                    "schedule": task.schedule,
                    "enabled": task.enabled,
                    "maxRetries": task.max_retries,
                    "retryDelaySeconds": task.retry_delay_seconds,
                    "steps": task.steps,
                })
                .to_string(),
            )
        })
        .collect()
}

fn load_connection_documents(
    connections: &ConnectionsApplicationService,
    source_id: &str,
) -> Result<Vec<KnowledgeDocumentRecord>> {
    connections
        .list_profiles()?
        .into_iter()
        .map(|profile| {
            build_document(
                source_id,
                &format!("connections/{}.json", profile.profile_id),
                &profile.name,
                &serde_json::to_string(&profile)
                    .map_err(|error| AppError::Serialization(format!("Serialize connection profile failed: {error}")))?,
            )
        })
        .collect()
}

async fn load_remote_documents(
    remote_fs: &RemoteFileSystemApplicationService,
    session_id: &str,
    root: &str,
    source_id: &str,
) -> Result<Vec<KnowledgeDocumentRecord>> {
    let mut files = Vec::new();
    collect_remote_files(remote_fs, session_id, root, &mut files).await?;
    let mut results = Vec::new();
    for file in files.into_iter().take(MAX_INDEX_DOCUMENTS) {
        let content = remote_fs.read_file(session_id, &file).await?;
        results.push(build_document(
            source_id,
            &file,
            Path::new(&file)
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("document"),
            &content.content,
        )?);
    }
    Ok(results)
}

async fn collect_remote_files(
    remote_fs: &RemoteFileSystemApplicationService,
    session_id: &str,
    root: &str,
    files: &mut Vec<String>,
) -> Result<()> {
    let mut stack = vec![root.to_string()];
    while let Some(current) = stack.pop() {
        if files.len() >= MAX_INDEX_DOCUMENTS {
            break;
        }
        let info = remote_fs.stat(session_id, &current).await?;
        if !info.is_dir {
            if is_supported_text_file(Path::new(&info.path))
                && info.size as usize <= MAX_INDEX_FILE_BYTES
            {
                files.push(info.path);
            }
            continue;
        }

        let entries = remote_fs.list_dir(session_id, &current).await?;
        for entry in entries.into_iter().rev() {
            if entry.is_dir {
                stack.push(entry.path);
            } else if is_supported_text_file(Path::new(&entry.path))
                && entry.size as usize <= MAX_INDEX_FILE_BYTES
            {
                files.push(entry.path);
            }
            if files.len() >= MAX_INDEX_DOCUMENTS {
                break;
            }
        }
    }
    Ok(())
}

fn build_document(
    source_id: &str,
    path: &str,
    title: &str,
    content: &str,
) -> Result<KnowledgeDocumentRecord> {
    let body_hash = hash_content(content);
    let document_id = hash_content(&format!("{source_id}:{path}"));
    let chunks = chunk_text(content)
        .into_iter()
        .enumerate()
        .map(|(index, chunk)| KnowledgeChunkRecord {
            id: hash_content(&format!("{document_id}:{index}")),
            document_id: document_id.clone(),
            source_id: source_id.to_string(),
            chunk_index: index as i64,
            title: title.to_string(),
            content: chunk.clone(),
            metadata: json!({ "path": path }),
        })
        .collect::<Vec<_>>();
    Ok(KnowledgeDocumentRecord {
        id: document_id,
        source_id: source_id.to_string(),
        path: path.to_string(),
        title: title.to_string(),
        body_hash,
        metadata: json!({ "path": path }),
        chunks,
    })
}

fn chunk_text(content: &str) -> Vec<String> {
    if content.trim().is_empty() {
        return vec![String::new()];
    }
    let chars = content.chars().collect::<Vec<_>>();
    let mut chunks = Vec::new();
    let mut start = 0;
    while start < chars.len() {
        let end = (start + CHUNK_SIZE).min(chars.len());
        chunks.push(chars[start..end].iter().collect::<String>());
        if end == chars.len() {
            break;
        }
        start = end.saturating_sub(CHUNK_OVERLAP);
    }
    chunks
}

fn hash_content(content: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(content.as_bytes());
    let hash = hasher.finalize();
    hash.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn is_supported_text_file(path: &Path) -> bool {
    if let Some(extension) = path.extension().and_then(|value| value.to_str()) {
        matches!(
            extension.to_ascii_lowercase().as_str(),
            "txt"
                | "md"
                | "json"
                | "toml"
                | "yaml"
                | "yml"
                | "ini"
                | "conf"
                | "log"
                | "rs"
                | "ts"
                | "tsx"
                | "js"
                | "jsx"
                | "mjs"
                | "cjs"
                | "py"
                | "sh"
                | "ps1"
                | "sql"
                | "html"
                | "css"
                | "xml"
                | "go"
                | "java"
                | "kt"
                | "rb"
                | "php"
                | "c"
                | "cpp"
                | "h"
                | "hpp"
        )
    } else {
        true
    }
}

fn vector_store_headers(profile: &VectorStoreProfileDto) -> Result<HeaderMap> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if let Some(secret) = secrets::get_secret(&profile.secret_ref)? {
        match profile.kind {
            VectorStoreKind::Qdrant => {
                headers.insert(
                    "api-key",
                    HeaderValue::from_str(&secret).map_err(|error| {
                        AppError::Other(format!("Build Qdrant api-key header failed: {error}"))
                    })?,
                );
            }
            VectorStoreKind::Weaviate => {
                headers.insert(
                    AUTHORIZATION,
                    HeaderValue::from_str(&format!("Bearer {secret}")).map_err(|error| {
                        AppError::Other(format!(
                            "Build Weaviate authorization header failed: {error}"
                        ))
                    })?,
                );
            }
        }
    }
    Ok(headers)
}
