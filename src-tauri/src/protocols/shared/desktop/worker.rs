use serde::{de::DeserializeOwned, Deserialize, Serialize};

use super::{DesktopFrameRecordKindV2, DesktopFrameSlotDescriptor, DesktopProxyOptions};

pub const DESKTOP_WORKER_PROTOCOL_VERSION: u8 = 1;
pub const DESKTOP_WORKER_MAX_ENVELOPE_LEN: usize = 512 * 1024;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopWorkerEnvelopeKind {
    Hello,
    ConfigureSession,
    AttachViewer,
    DetachViewer,
    Input,
    SetProfile,
    Refresh,
    Pause,
    CloseSession,
    FrameReady,
    FramePayload,
    Clipboard,
    Metrics,
    Health,
    Ack,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerHello {
    pub worker_id: String,
    pub protocol: String,
    pub transport: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerFrameNotice {
    pub sequence: u64,
    pub record_kind: DesktopFrameRecordKindV2,
    pub slot: DesktopFrameSlotDescriptor,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerFramePayload {
    pub sequence: u64,
    pub record_kind: DesktopFrameRecordKindV2,
    pub payload: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerSessionConfig {
    pub width: u16,
    pub height: u16,
    pub target_fps: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub host: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub password: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proxy: Option<DesktopProxyOptions>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clipboard: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerClipboardPayload {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerHealthSnapshot {
    pub queue_depth: u32,
    pub dropped_frames: u64,
    pub restart_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWorkerEnvelope {
    pub version: u8,
    pub kind: DesktopWorkerEnvelopeKind,
    pub session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payload: Option<serde_json::Value>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DesktopWorkerProtocolError {
    EnvelopeTooLarge { len: usize, max: usize },
    InvalidFrameLength(usize),
    InvalidJson(String),
}

#[derive(Debug, Clone)]
pub struct DesktopWorkerEnvelopeDecoder {
    buffer: Vec<u8>,
    max_envelope_len: usize,
}

impl DesktopWorkerEnvelope {
    pub fn new(kind: DesktopWorkerEnvelopeKind, session_id: impl Into<String>) -> Self {
        Self {
            version: DESKTOP_WORKER_PROTOCOL_VERSION,
            kind,
            session_id: session_id.into(),
            request_id: None,
            message: None,
            payload: None,
        }
    }

    pub fn with_request_id(mut self, request_id: u64) -> Self {
        self.request_id = Some(request_id);
        self
    }

    pub fn with_message(mut self, message: impl Into<String>) -> Self {
        self.message = Some(message.into());
        self
    }

    pub fn with_payload<T>(mut self, payload: &T) -> Result<Self, DesktopWorkerProtocolError>
    where
        T: Serialize,
    {
        self.payload = Some(
            serde_json::to_value(payload)
                .map_err(|error| DesktopWorkerProtocolError::InvalidJson(error.to_string()))?,
        );
        Ok(self)
    }

    pub fn parse_payload<T>(&self) -> Result<T, DesktopWorkerProtocolError>
    where
        T: DeserializeOwned,
    {
        serde_json::from_value(self.payload.clone().ok_or_else(|| {
            DesktopWorkerProtocolError::InvalidJson("Worker envelope payload missing".to_string())
        })?)
        .map_err(|error| DesktopWorkerProtocolError::InvalidJson(error.to_string()))
    }
}

impl Default for DesktopWorkerEnvelopeDecoder {
    fn default() -> Self {
        Self {
            buffer: Vec::new(),
            max_envelope_len: DESKTOP_WORKER_MAX_ENVELOPE_LEN,
        }
    }
}

impl DesktopWorkerEnvelopeDecoder {
    pub fn with_max_envelope_len(max_envelope_len: usize) -> Self {
        Self {
            buffer: Vec::new(),
            max_envelope_len,
        }
    }

    pub fn push_bytes(&mut self, chunk: &[u8]) {
        self.buffer.extend_from_slice(chunk);
    }

    pub fn next_envelope(
        &mut self,
    ) -> Result<Option<DesktopWorkerEnvelope>, DesktopWorkerProtocolError> {
        if self.buffer.len() < 4 {
            return Ok(None);
        }

        let frame_len = u32::from_le_bytes([
            self.buffer[0],
            self.buffer[1],
            self.buffer[2],
            self.buffer[3],
        ]) as usize;
        if frame_len == 0 || frame_len > self.max_envelope_len {
            return Err(DesktopWorkerProtocolError::InvalidFrameLength(frame_len));
        }
        if self.buffer.len() < frame_len + 4 {
            return Ok(None);
        }

        let frame = self.buffer[4..frame_len + 4].to_vec();
        self.buffer.drain(..frame_len + 4);
        decode_worker_envelope(&frame).map(Some)
    }
}

pub fn encode_worker_envelope(
    envelope: &DesktopWorkerEnvelope,
) -> Result<Vec<u8>, DesktopWorkerProtocolError> {
    let payload = serde_json::to_vec(envelope)
        .map_err(|error| DesktopWorkerProtocolError::InvalidJson(error.to_string()))?;
    if payload.len() > DESKTOP_WORKER_MAX_ENVELOPE_LEN {
        return Err(DesktopWorkerProtocolError::EnvelopeTooLarge {
            len: payload.len(),
            max: DESKTOP_WORKER_MAX_ENVELOPE_LEN,
        });
    }

    let mut framed = Vec::with_capacity(payload.len() + 4);
    framed.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    framed.extend_from_slice(&payload);
    Ok(framed)
}

pub fn decode_worker_envelope(
    payload: &[u8],
) -> Result<DesktopWorkerEnvelope, DesktopWorkerProtocolError> {
    serde_json::from_slice(payload)
        .map_err(|error| DesktopWorkerProtocolError::InvalidJson(error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::{
        decode_worker_envelope, encode_worker_envelope, DesktopWorkerEnvelope,
        DesktopWorkerEnvelopeDecoder, DesktopWorkerEnvelopeKind, DesktopWorkerFrameNotice,
        DesktopWorkerFramePayload, DesktopWorkerHealthSnapshot, DesktopWorkerHello,
        DesktopWorkerProtocolError, DesktopWorkerSessionConfig, DESKTOP_WORKER_PROTOCOL_VERSION,
    };
    use crate::protocols::shared::desktop::{DesktopFrameRecordKindV2, DesktopFrameSlotDescriptor};

    #[test]
    fn worker_envelope_round_trips_typed_payloads() {
        let envelope =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::FrameReady, "session-1")
                .with_request_id(9)
                .with_payload(&DesktopWorkerFrameNotice {
                    sequence: 42,
                    record_kind: DesktopFrameRecordKindV2::PatchBatch,
                    slot: DesktopFrameSlotDescriptor {
                        slot_id: 3,
                        generation: 8,
                        len: 4096,
                    },
                })
                .unwrap();

        let framed = encode_worker_envelope(&envelope).unwrap();
        let decoded = decode_worker_envelope(&framed[4..]).unwrap();
        let payload: DesktopWorkerFrameNotice = decoded.parse_payload().unwrap();

        assert_eq!(decoded.version, DESKTOP_WORKER_PROTOCOL_VERSION);
        assert_eq!(decoded.kind, DesktopWorkerEnvelopeKind::FrameReady);
        assert_eq!(decoded.request_id, Some(9));
        assert_eq!(payload.sequence, 42);
        assert_eq!(payload.record_kind, DesktopFrameRecordKindV2::PatchBatch);
        assert_eq!(payload.slot.slot_id, 3);
    }

    #[test]
    fn decoder_handles_partial_chunks_and_multiple_frames() {
        let hello = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Hello, "session-a")
            .with_payload(&DesktopWorkerHello {
                worker_id: "worker-v2".to_string(),
                protocol: "vnc".to_string(),
                transport: "stdio-length-prefixed-json".to_string(),
            })
            .unwrap();
        let health = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Health, "session-a")
            .with_payload(&DesktopWorkerHealthSnapshot {
                queue_depth: 2,
                dropped_frames: 3,
                restart_count: 1,
            })
            .unwrap();
        let mut stream = encode_worker_envelope(&hello).unwrap();
        stream.extend_from_slice(&encode_worker_envelope(&health).unwrap());

        let mut decoder = DesktopWorkerEnvelopeDecoder::default();
        decoder.push_bytes(&stream[..5]);
        assert_eq!(decoder.next_envelope().unwrap(), None);

        decoder.push_bytes(&stream[5..]);
        let first = decoder.next_envelope().unwrap().unwrap();
        let second = decoder.next_envelope().unwrap().unwrap();

        let hello_payload: DesktopWorkerHello = first.parse_payload().unwrap();
        let health_payload: DesktopWorkerHealthSnapshot = second.parse_payload().unwrap();
        assert_eq!(hello_payload.worker_id, "worker-v2");
        assert_eq!(health_payload.queue_depth, 2);
        assert_eq!(decoder.next_envelope().unwrap(), None);
    }

    #[test]
    fn worker_session_config_serializes_with_payload() {
        let envelope =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::ConfigureSession, "session-2")
                .with_payload(&DesktopWorkerSessionConfig {
                    width: 1600,
                    height: 900,
                    target_fps: 55,
                    host: Some("127.0.0.1".to_string()),
                    port: Some(3389),
                    username: Some("admin".to_string()),
                    password: Some("secret".to_string()),
                    proxy: None,
                    clipboard: Some(true),
                })
                .unwrap();

        let framed = encode_worker_envelope(&envelope).unwrap();
        let decoded = decode_worker_envelope(&framed[4..]).unwrap();
        let payload: DesktopWorkerSessionConfig = decoded.parse_payload().unwrap();

        assert_eq!(payload.width, 1600);
        assert_eq!(payload.height, 900);
        assert_eq!(payload.target_fps, 55);
        assert_eq!(payload.host.as_deref(), Some("127.0.0.1"));
        assert_eq!(payload.port, Some(3389));
        assert_eq!(payload.username.as_deref(), Some("admin"));
        assert_eq!(payload.password.as_deref(), Some("secret"));
        assert_eq!(payload.clipboard, Some(true));
    }

    #[test]
    fn worker_frame_payload_round_trips() {
        let record = vec![1_u8, 2, 3, 4, 5];
        let envelope =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::FramePayload, "session-3")
                .with_payload(&DesktopWorkerFramePayload {
                    sequence: 99,
                    record_kind: DesktopFrameRecordKindV2::FullFrame,
                    payload: record.clone(),
                })
                .unwrap();

        let framed = encode_worker_envelope(&envelope).unwrap();
        let decoded = decode_worker_envelope(&framed[4..]).unwrap();
        let payload: DesktopWorkerFramePayload = decoded.parse_payload().unwrap();

        assert_eq!(payload.sequence, 99);
        assert_eq!(payload.record_kind, DesktopFrameRecordKindV2::FullFrame);
        assert_eq!(payload.payload, record);
    }

    #[test]
    fn encoder_rejects_oversized_payloads() {
        let envelope = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Error, "session-x")
            .with_message("too-large")
            .with_payload(&serde_json::json!({
                "blob": "x".repeat(600_000),
            }))
            .unwrap();

        assert!(matches!(
            encode_worker_envelope(&envelope).unwrap_err(),
            DesktopWorkerProtocolError::EnvelopeTooLarge { .. }
        ));
    }

    #[test]
    fn decoder_rejects_invalid_frame_length_before_json_parse() {
        let mut decoder = DesktopWorkerEnvelopeDecoder::with_max_envelope_len(32);
        decoder.push_bytes(&64_u32.to_le_bytes());

        assert_eq!(
            decoder.next_envelope().unwrap_err(),
            DesktopWorkerProtocolError::InvalidFrameLength(64)
        );
    }
}
