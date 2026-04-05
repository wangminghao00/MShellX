use serde::Serialize;

use crate::ai::models::{ChatChunk, ChatChunkPayload};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChunkFrame {
    pub slot_id: String,
    pub session_id: String,
    pub generation: u64,
    pub run_id: String,
    pub seq: u64,
    pub payload: ChatChunkPayload,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiDoneFrame {
    pub slot_id: String,
    pub session_id: String,
    pub generation: u64,
    pub run_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiErrorFrame {
    pub slot_id: String,
    pub session_id: String,
    pub generation: u64,
    pub run_id: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCancelFrame {
    pub slot_id: String,
    pub session_id: String,
    pub generation: u64,
    pub run_id: String,
}

#[derive(Debug, Clone)]
pub enum AiWsEnvelope {
    Chunk(AiChunkFrame),
    Done(AiDoneFrame),
    Error(AiErrorFrame),
    Cancel(AiCancelFrame),
}

pub fn map_chat_chunk(slot_id: &str, generation: u64, chunk: ChatChunk) -> AiWsEnvelope {
    match chunk {
        ChatChunk::Chunk {
            run_id,
            seq,
            payload,
        } => AiWsEnvelope::Chunk(AiChunkFrame {
            slot_id: slot_id.to_string(),
            session_id: run_id.clone(),
            generation,
            run_id,
            seq,
            payload,
        }),
        ChatChunk::Done { run_id } => AiWsEnvelope::Done(AiDoneFrame {
            slot_id: slot_id.to_string(),
            session_id: run_id.clone(),
            generation,
            run_id,
        }),
        ChatChunk::Error { run_id, message } => AiWsEnvelope::Error(AiErrorFrame {
            slot_id: slot_id.to_string(),
            session_id: run_id.clone(),
            generation,
            run_id,
            message,
        }),
        ChatChunk::Canceled { run_id } => AiWsEnvelope::Cancel(AiCancelFrame {
            slot_id: slot_id.to_string(),
            session_id: run_id.clone(),
            generation,
            run_id,
        }),
    }
}
