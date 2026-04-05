use std::fs;
use std::path::{Path, PathBuf};

use serde_json::json;
use sha2::{Digest, Sha256};

use crate::ai::models::{
    IngestionJobDto, KnowledgeChunkRecord, KnowledgeDocumentRecord, KnowledgeJobStatus,
    KnowledgeSourceDto, KnowledgeSourceKind,
};
use crate::ai::rag::{Embedder, EmbedderService, QdrantVectorStore, VectorPoint, VectorStore};
use crate::ai::repo::{knowledge_repo, provider_repo};
use crate::application::{
    ConnectionsApplicationService, RemoteFileSystemApplicationService,
    RuntimeSessionsApplicationService, SchedulerApplicationService,
};
use crate::errors::{AppError, Result};
use crate::services::scripts;

const MAX_INDEX_FILE_BYTES: usize = 512 * 1024;
const MAX_INDEX_DOCUMENTS: usize = 400;
const CHUNK_SIZE: usize = 1200;
const CHUNK_OVERLAP: usize = 180;

#[derive(Clone)]
pub struct SourceIndexer {
    connections: ConnectionsApplicationService,
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
    scheduler: SchedulerApplicationService,
    embedder: EmbedderService,
    vector_store: QdrantVectorStore,
}

impl SourceIndexer {
    pub fn new(
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
        embedder: EmbedderService,
        vector_store: QdrantVectorStore,
    ) -> Self {
        Self {
            connections,
            runtime_sessions,
            remote_fs,
            scheduler,
            embedder,
            vector_store,
        }
    }

    pub async fn sync_source(&self, source_id: &str) -> Result<IngestionJobDto> {
        let source = knowledge_repo::get_source(source_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI source `{source_id}`")))?;
        let mut job = knowledge_repo::new_ingestion_job(source.id.clone());
        knowledge_repo::upsert_ingestion_job(&job)?;
        knowledge_repo::update_source_state(&source.id, "indexing", None)?;

        let documents = self.load_documents(&source).await?;
        job.processed_documents = documents.len() as i64;
        job.processed_chunks = documents
            .iter()
            .map(|item| item.chunks.len())
            .sum::<usize>() as i64;
        knowledge_repo::replace_source_documents(&source.id, &documents)?;

        match self.sync_vector_store(&source, &documents).await {
            Ok(true) => {
                job.status = KnowledgeJobStatus::Indexed;
                job.step = "indexed".to_string();
                job.message = format!(
                    "Indexed {} documents and {} chunks",
                    job.processed_documents, job.processed_chunks
                );
            }
            Ok(false) => {
                job.status = KnowledgeJobStatus::Indexed;
                job.step = "indexed".to_string();
                job.message = format!(
                    "Indexed {} documents locally; vector sync skipped",
                    job.processed_documents
                );
            }
            Err(error) => {
                log::warn!(
                    "AI source vector sync degraded for {}: {}",
                    source.id,
                    error
                );
                job.status = KnowledgeJobStatus::Degraded;
                job.step = "degraded".to_string();
                job.message = error.to_string();
            }
        }

        job.updated_at = crate::utils::unix_timestamp_ms() as i64;
        knowledge_repo::upsert_ingestion_job(&job)?;
        knowledge_repo::update_source_state(
            &source.id,
            match job.status {
                KnowledgeJobStatus::Indexed => "indexed",
                KnowledgeJobStatus::Degraded => "degraded",
                _ => "failed",
            },
            Some(job.updated_at),
        )?;
        Ok(job)
    }

    pub fn recover_incomplete_jobs(&self) -> Result<()> {
        for mut job in knowledge_repo::list_recoverable_ingestion_jobs()? {
            job.status = KnowledgeJobStatus::Failed;
            job.step = "failed".to_string();
            job.message = "Interrupted by previous shutdown".to_string();
            job.updated_at = crate::utils::unix_timestamp_ms() as i64;
            knowledge_repo::upsert_ingestion_job(&job)?;
            knowledge_repo::update_source_state(&job.source_id, "failed", None)?;
        }
        Ok(())
    }

    async fn sync_vector_store(
        &self,
        source: &KnowledgeSourceDto,
        documents: &[KnowledgeDocumentRecord],
    ) -> Result<bool> {
        let Some(profile) = provider_repo::enabled_vector_store_profile()? else {
            return Ok(false);
        };

        let chunks = documents
            .iter()
            .flat_map(|document| document.chunks.iter().cloned())
            .collect::<Vec<_>>();
        if chunks.is_empty() {
            return Ok(false);
        }

        let inputs = chunks
            .iter()
            .map(|chunk| format!("{}\n\n{}", chunk.title, chunk.content))
            .collect::<Vec<_>>();
        let Some(vectors) = self.embedder.embed_many(&inputs).await? else {
            return Ok(false);
        };
        if vectors.len() != chunks.len() {
            return Err(AppError::InvalidPayload(
                "Embedding vector count does not match chunk count".to_string(),
            ));
        }

        let points = chunks
            .into_iter()
            .zip(vectors)
            .map(|(chunk, vector)| VectorPoint {
                id: chunk.id.clone(),
                vector,
                payload: json!({
                    "chunk_id": chunk.id,
                    "document_id": chunk.document_id,
                    "source_id": source.id,
                    "title": chunk.title,
                    "content": chunk.content,
                    "metadata": chunk.metadata,
                }),
            })
            .collect::<Vec<_>>();

        self.vector_store
            .replace_source_points(&profile, &source.id, &points)
            .await?;
        Ok(true)
    }

    async fn load_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        match source.kind {
            KnowledgeSourceKind::LocalPath => self.load_local_documents(source),
            KnowledgeSourceKind::RemotePath => self.load_remote_documents(source).await,
            KnowledgeSourceKind::Scripts => self.load_script_documents(source),
            KnowledgeSourceKind::Tasks => self.load_task_documents(source),
            KnowledgeSourceKind::Connections => self.load_connection_documents(source),
        }
    }

    fn load_local_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let path = PathBuf::from(source.location.trim());
        if !path.exists() {
            return Err(AppError::Other(format!(
                "AI source path does not exist: {}",
                path.display()
            )));
        }
        let mut paths = Vec::new();
        collect_local_paths(&path, &mut paths)?;
        build_documents_from_paths(&source.id, &paths)
    }

    async fn load_remote_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let target_path = source.location.trim();
        if target_path.is_empty() {
            return Err(AppError::InvalidArgumentRequired("location"));
        }

        let (session_id, ephemeral) = if let Some(session_id) = source
            .session_id
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            (session_id.to_string(), false)
        } else if let Some(connection_id) = source
            .connection_id
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            (
                self.runtime_sessions
                    .open_connection(connection_id)
                    .await?
                    .session_id,
                true,
            )
        } else {
            return Err(AppError::Other(
                "Remote AI sources require a session_id or connection_id".to_string(),
            ));
        };

        let result = self
            .collect_remote_documents(&source.id, &session_id, target_path)
            .await;
        if ephemeral {
            let _ = self.runtime_sessions.close(&session_id).await;
        }
        result
    }

    async fn collect_remote_documents(
        &self,
        source_id: &str,
        session_id: &str,
        target_path: &str,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let stat = self.remote_fs.stat(session_id, target_path).await?;
        let mut files = Vec::new();
        if stat.is_dir {
            let mut stack = vec![stat.path];
            while let Some(current) = stack.pop() {
                for child in self.remote_fs.list_dir(session_id, &current).await? {
                    if files.len() >= MAX_INDEX_DOCUMENTS {
                        break;
                    }
                    if child.is_dir {
                        stack.push(child.path);
                    } else {
                        files.push(child.path);
                    }
                }
            }
        } else {
            files.push(stat.path);
        }

        let mut documents = Vec::new();
        for remote_path in files.into_iter().take(MAX_INDEX_DOCUMENTS) {
            let file = self.remote_fs.read_file(session_id, &remote_path).await?;
            if file.content.len() > MAX_INDEX_FILE_BYTES {
                continue;
            }
            if let Some(document) =
                build_document(source_id, &remote_path, &remote_path, &file.content)?
            {
                documents.push(document);
            }
        }
        Ok(documents)
    }

    fn load_script_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let filter = source.location.trim();
        scripts::list_scripts()?
            .into_iter()
            .filter(|script| filter.is_empty() || script.id == filter)
            .take(MAX_INDEX_DOCUMENTS)
            .map(|script| {
                build_document(
                    &source.id,
                    &script.id,
                    &script.name,
                    &script.commands.join("\n"),
                )
            })
            .collect::<Result<Vec<_>>>()
            .map(|items| items.into_iter().flatten().collect())
    }

    fn load_task_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let filter = source.location.trim();
        self.scheduler
            .list_tasks()
            .into_iter()
            .filter(|task| filter.is_empty() || task.id == filter)
            .take(MAX_INDEX_DOCUMENTS)
            .map(|task| {
                let content = serde_json::to_string_pretty(&task).map_err(|error| {
                    AppError::Serialization(format!("Encode scheduler task failed: {error}"))
                })?;
                build_document(&source.id, &task.id, &task.name, &content)
            })
            .collect::<Result<Vec<_>>>()
            .map(|items| items.into_iter().flatten().collect())
    }

    fn load_connection_documents(
        &self,
        source: &KnowledgeSourceDto,
    ) -> Result<Vec<KnowledgeDocumentRecord>> {
        let filter = source.location.trim();
        self.connections
            .list_profiles()?
            .into_iter()
            .filter(|profile| filter.is_empty() || profile.profile_id == filter)
            .take(MAX_INDEX_DOCUMENTS)
            .map(|profile| {
                let content = serde_json::to_string_pretty(&profile).map_err(|error| {
                    AppError::Serialization(format!("Encode connection profile failed: {error}"))
                })?;
                build_document(&source.id, &profile.profile_id, &profile.name, &content)
            })
            .collect::<Result<Vec<_>>>()
            .map(|items| items.into_iter().flatten().collect())
    }
}

fn collect_local_paths(path: &Path, files: &mut Vec<PathBuf>) -> Result<()> {
    if files.len() >= MAX_INDEX_DOCUMENTS {
        return Ok(());
    }
    if path.is_file() {
        files.push(path.to_path_buf());
        return Ok(());
    }

    for entry in fs::read_dir(path)
        .map_err(|error| AppError::Other(format!("Read AI source directory failed: {error}")))?
    {
        let entry = entry
            .map_err(|error| AppError::Other(format!("Read AI source entry failed: {error}")))?;
        let child = entry.path();
        if child.is_dir() {
            collect_local_paths(&child, files)?;
        } else if child.is_file() {
            files.push(child);
        }
        if files.len() >= MAX_INDEX_DOCUMENTS {
            break;
        }
    }
    Ok(())
}

fn build_documents_from_paths(
    source_id: &str,
    paths: &[PathBuf],
) -> Result<Vec<KnowledgeDocumentRecord>> {
    let mut documents = Vec::new();
    for path in paths.iter().take(MAX_INDEX_DOCUMENTS) {
        let bytes = match fs::read(path) {
            Ok(bytes) => bytes,
            Err(_) => continue,
        };
        if bytes.len() > MAX_INDEX_FILE_BYTES {
            continue;
        }
        let Ok(content) = String::from_utf8(bytes) else {
            continue;
        };
        if let Some(document) = build_document(
            source_id,
            &path.to_string_lossy(),
            path.file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("document"),
            &content,
        )? {
            documents.push(document);
        }
    }
    Ok(documents)
}

fn build_document(
    source_id: &str,
    path: &str,
    title: &str,
    content: &str,
) -> Result<Option<KnowledgeDocumentRecord>> {
    let normalized = content.replace("\r\n", "\n").trim().to_string();
    if normalized.is_empty() {
        return Ok(None);
    }

    let document_id = hash_id("doc", source_id, path);
    let body_hash = hash_value(&normalized);
    Ok(Some(KnowledgeDocumentRecord {
        id: document_id.clone(),
        source_id: source_id.to_string(),
        path: path.to_string(),
        title: title.to_string(),
        body_hash,
        metadata: json!({ "path": path, "title": title }),
        chunks: split_into_chunks(source_id, &document_id, title, &normalized),
    }))
}

fn split_into_chunks(
    source_id: &str,
    document_id: &str,
    title: &str,
    content: &str,
) -> Vec<KnowledgeChunkRecord> {
    let chars = content.chars().collect::<Vec<_>>();
    if chars.is_empty() {
        return Vec::new();
    }

    let mut chunks = Vec::new();
    let mut index = 0_usize;
    let mut chunk_index = 0_i64;
    while index < chars.len() {
        let end = (index + CHUNK_SIZE).min(chars.len());
        let text = chars[index..end]
            .iter()
            .collect::<String>()
            .trim()
            .to_string();
        if !text.is_empty() {
            chunks.push(KnowledgeChunkRecord {
                id: hash_id("chunk", document_id, &format!("{chunk_index}:{text}")),
                document_id: document_id.to_string(),
                source_id: source_id.to_string(),
                chunk_index,
                title: title.to_string(),
                content: text,
                metadata: json!({ "title": title }),
            });
            chunk_index += 1;
        }
        if end >= chars.len() {
            break;
        }
        index = end.saturating_sub(CHUNK_OVERLAP);
    }
    chunks
}

fn hash_id(prefix: &str, left: &str, right: &str) -> String {
    format!(
        "{}-{}",
        prefix,
        &hash_value(&format!("{left}:{right}"))[..24]
    )
}

fn hash_value(value: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(value.as_bytes());
    format!("{:x}", hasher.finalize())
}
