use serde::{Deserialize, Serialize};
use serde_json::Value;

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
pub enum KnowledgeJobStatus {
    Pending,
    Running,
    Indexed,
    Degraded,
    Failed,
    Canceled,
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
