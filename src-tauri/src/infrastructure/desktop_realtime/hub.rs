use std::fmt;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};

use bytes::Bytes;
use dashmap::DashMap;
use tokio::sync::{mpsc, Notify};

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopFrameData, DesktopFramePatchRecordV2, DesktopFrameRecordKindV2, DesktopFrameRecordRef,
    DesktopFrameRecordV2, DesktopFrameRing, DesktopFrameRingEntry, DesktopFrameRingStats,
    DesktopFrameSlotError, DesktopFrameSlotLease, DesktopFrameSlotPool, DesktopSessionHandle,
    DesktopViewerControlEventV2,
};

const DESKTOP_FRAME_SLOT_COUNT: usize = 4;
const DESKTOP_FRAME_SLOT_CAPACITY: usize = 16 * 1024 * 1024;
const DESKTOP_FRAME_CHUNK_BYTES: usize = 1024 * 1024;
const DESKTOP_MAX_PENDING_FRAME_RECORDS: usize = 40;

#[derive(Debug, Clone)]
pub enum DesktopRealtimeOutboundMessage {
    Control(DesktopViewerControlEventV2),
    Binary(Bytes),
    Close,
}

pub type DesktopRealtimeSender = mpsc::UnboundedSender<DesktopRealtimeOutboundMessage>;

#[derive(Clone)]
struct DesktopRealtimeAttachment {
    id: u64,
    session: DesktopSessionHandle,
    sender: DesktopRealtimeSender,
    frame_queue: DesktopRealtimeFrameQueue,
}

#[derive(Clone)]
struct DesktopRealtimeFrameQueue {
    inner: Arc<DesktopRealtimeFrameQueueInner>,
}

struct DesktopRealtimeFrameQueueInner {
    sender: DesktopRealtimeSender,
    state: Mutex<DesktopRealtimeFrameQueueState>,
    notify: Notify,
}

#[derive(Debug)]
struct DesktopRealtimeFrameQueueState {
    ring: DesktopFrameRing,
    closed: bool,
}

#[derive(Clone)]
pub struct DesktopRealtimeSessionHub {
    attachments: Arc<DashMap<String, DesktopRealtimeAttachment>>,
    frame_slots: DesktopFrameSlotPool,
    next_attachment_id: Arc<AtomicU64>,
}

impl fmt::Debug for DesktopRealtimeSessionHub {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("DesktopRealtimeSessionHub")
            .field("attachment_count", &self.attachments.len())
            .field("slot_count", &self.frame_slots.slot_count())
            .field("slot_capacity", &self.frame_slots.slot_capacity())
            .finish()
    }
}

impl Default for DesktopRealtimeSessionHub {
    fn default() -> Self {
        Self {
            attachments: Arc::new(DashMap::new()),
            frame_slots: DesktopFrameSlotPool::new(
                DESKTOP_FRAME_SLOT_COUNT,
                DESKTOP_FRAME_SLOT_CAPACITY,
            )
            .expect("desktop realtime slot pool should initialize"),
            next_attachment_id: Arc::new(AtomicU64::new(0)),
        }
    }
}

impl DesktopRealtimeSessionHub {
    pub fn attach(
        &self,
        session_id: String,
        session: DesktopSessionHandle,
        sender: DesktopRealtimeSender,
    ) {
        let attachment = DesktopRealtimeAttachment {
            id: self.next_attachment_id.fetch_add(1, Ordering::SeqCst) + 1,
            session,
            sender: sender.clone(),
            frame_queue: DesktopRealtimeFrameQueue::new(sender),
        };

        if let Some(previous) = self
            .attachments
            .insert(session_id.clone(), attachment.clone())
        {
            previous.frame_queue.close();
        }

        tokio::spawn(run_frame_pump(
            self.attachments.clone(),
            session_id,
            attachment,
        ));
    }

    pub fn detach(&self, session_id: &str) {
        if let Some((_, attachment)) = self.attachments.remove(session_id) {
            attachment.frame_queue.close();
        }
    }

    #[must_use]
    pub fn is_attached(&self, session_id: &str) -> bool {
        self.attachments.contains_key(session_id)
    }

    pub fn send_control(&self, session_id: &str, event: DesktopViewerControlEventV2) -> Result<()> {
        let attachment = self
            .attachments
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        attachment
            .sender
            .send(DesktopRealtimeOutboundMessage::Control(event))
            .map_err(|_| AppError::Other("Desktop realtime control channel closed".to_string()))
    }

    pub async fn send_frame_record(
        &self,
        session_id: &str,
        record: &DesktopFrameRecordV2,
    ) -> Result<()> {
        let attachment = self
            .attachments
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let surface_generation = attachment
            .session
            .surface_generation_for_record(record.kind())
            .await;
        let stats =
            attachment
                .frame_queue
                .enqueue_record(&self.frame_slots, record, surface_generation)?;
        attachment
            .session
            .sync_viewer_transport_metrics(stats.queue_depth, stats.backlog, stats.dropped_frames)
            .await;
        Ok(())
    }

    pub async fn send_frame_record_ref(
        &self,
        session_id: &str,
        record: &DesktopFrameRecordRef<'_>,
    ) -> Result<()> {
        let attachment = self
            .attachments
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let surface_generation = attachment
            .session
            .surface_generation_for_record(record.kind())
            .await;
        let stats = attachment.frame_queue.enqueue_record_ref(
            &self.frame_slots,
            record,
            surface_generation,
        )?;
        attachment
            .session
            .sync_viewer_transport_metrics(stats.queue_depth, stats.backlog, stats.dropped_frames)
            .await;
        Ok(())
    }
}

impl fmt::Debug for DesktopRealtimeFrameQueue {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let stats = self
            .inner
            .state
            .lock()
            .map(|guard| guard.ring.stats())
            .unwrap_or_default();
        formatter
            .debug_struct("DesktopRealtimeFrameQueue")
            .field("queue_depth", &stats.queue_depth)
            .field("backlog", &stats.backlog)
            .field("dropped_frames", &stats.dropped_frames)
            .finish()
    }
}

impl DesktopRealtimeFrameQueue {
    fn new(sender: DesktopRealtimeSender) -> Self {
        Self {
            inner: Arc::new(DesktopRealtimeFrameQueueInner {
                sender,
                state: Mutex::new(DesktopRealtimeFrameQueueState {
                    ring: DesktopFrameRing::new(DESKTOP_MAX_PENDING_FRAME_RECORDS),
                    closed: false,
                }),
                notify: Notify::new(),
            }),
        }
    }

    fn enqueue_record(
        &self,
        frame_slots: &DesktopFrameSlotPool,
        record: &DesktopFrameRecordV2,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        if matches!(record, DesktopFrameRecordV2::FullFrame { .. }) {
            return self.enqueue_full_frame_record(record, surface_generation);
        }
        if matches!(record, DesktopFrameRecordV2::PatchBatch { .. })
            && (record.encoded_len() > frame_slots.slot_capacity()
                || record.encoded_len() > DESKTOP_FRAME_CHUNK_BYTES)
        {
            return self.enqueue_large_patch_batch_record(record, surface_generation);
        }
        loop {
            let mut guard =
                self.inner.state.lock().map_err(|_| {
                    AppError::Other("Desktop realtime queue lock poisoned".to_string())
                })?;
            if guard.closed {
                return Err(AppError::Other(
                    "Desktop realtime frame queue is closed".to_string(),
                ));
            }
            if matches!(
                record.kind(),
                crate::protocols::shared::desktop::DesktopFrameRecordKindV2::PatchBatch
            ) {
                if guard.ring.has_pending_priority_renderable() {
                    guard.ring.record_drop(1);
                    return Ok(guard.ring.stats());
                }
                guard.ring.clear_patch_batches();
            }

            let next_sequence = guard.ring.next_sequence_hint();
            match frame_slots.try_write_with(record.encoded_len(), |buffer| {
                record.encode_into_with_header(buffer, next_sequence, surface_generation)
            }) {
                Ok(lease) => {
                    let data = slot_backed_frame(frame_slots, lease);
                    let descriptor = guard.ring.push(record.kind(), data);
                    debug_assert_eq!(descriptor.sequence, next_sequence);
                    let stats = guard.ring.stats();
                    drop(guard);
                    self.inner.notify.notify_one();
                    return Ok(stats);
                }
                Err(DesktopFrameSlotError::NoFreeSlots) => {
                    if !guard.ring.drop_one_for_budget() {
                        return Err(AppError::Other(
                            "Desktop realtime slot pool saturated with no releasable frame"
                                .to_string(),
                        ));
                    }
                    drop(guard);
                    self.inner.notify.notify_one();
                }
                Err(error) => {
                    return Err(AppError::Other(format!(
                        "Desktop realtime slot encode failed: {error:?}"
                    )));
                }
            }
        }
    }

    fn enqueue_record_ref(
        &self,
        frame_slots: &DesktopFrameSlotPool,
        record: &DesktopFrameRecordRef<'_>,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        if matches!(record, DesktopFrameRecordRef::FullFrame { .. }) {
            return self.enqueue_full_frame_record_ref(record, surface_generation);
        }
        if matches!(record, DesktopFrameRecordRef::PatchBatch { .. })
            && (record.encoded_len() > frame_slots.slot_capacity()
                || record.encoded_len() > DESKTOP_FRAME_CHUNK_BYTES)
        {
            return self.enqueue_large_patch_batch_record_ref(record, surface_generation);
        }
        loop {
            let mut guard =
                self.inner.state.lock().map_err(|_| {
                    AppError::Other("Desktop realtime queue lock poisoned".to_string())
                })?;
            if guard.closed {
                return Err(AppError::Other(
                    "Desktop realtime frame queue is closed".to_string(),
                ));
            }
            if matches!(
                record.kind(),
                crate::protocols::shared::desktop::DesktopFrameRecordKindV2::PatchBatch
            ) {
                if guard.ring.has_pending_priority_renderable() {
                    guard.ring.record_drop(1);
                    return Ok(guard.ring.stats());
                }
                guard.ring.clear_patch_batches();
            }

            let next_sequence = guard.ring.next_sequence_hint();
            match frame_slots.try_write_with(record.encoded_len(), |buffer| {
                record.encode_into(buffer, next_sequence, surface_generation)
            }) {
                Ok(lease) => {
                    let data = slot_backed_frame(frame_slots, lease);
                    let descriptor = guard.ring.push(record.kind(), data);
                    debug_assert_eq!(descriptor.sequence, next_sequence);
                    let stats = guard.ring.stats();
                    drop(guard);
                    self.inner.notify.notify_one();
                    return Ok(stats);
                }
                Err(DesktopFrameSlotError::NoFreeSlots) => {
                    if !guard.ring.drop_one_for_budget() {
                        return Err(AppError::Other(
                            "Desktop realtime slot pool saturated with no releasable frame"
                                .to_string(),
                        ));
                    }
                    drop(guard);
                    self.inner.notify.notify_one();
                }
                Err(error) => {
                    return Err(AppError::Other(format!(
                        "Desktop realtime slot encode failed: {error:?}"
                    )));
                }
            }
        }
    }

    fn enqueue_full_frame_record(
        &self,
        record: &DesktopFrameRecordV2,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let DesktopFrameRecordV2::FullFrame {
            width,
            height,
            rgba,
        } = record
        else {
            return Err(AppError::Other(
                "Desktop realtime full-frame enqueue expected a full-frame record".to_string(),
            ));
        };
        self.enqueue_full_frame_chunks(*width, *height, rgba, surface_generation)
    }

    fn enqueue_full_frame_record_ref(
        &self,
        record: &DesktopFrameRecordRef<'_>,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let DesktopFrameRecordRef::FullFrame {
            width,
            height,
            rgba,
        } = record
        else {
            return Err(AppError::Other(
                "Desktop realtime full-frame enqueue expected a full-frame ref".to_string(),
            ));
        };
        self.enqueue_full_frame_chunks(*width, *height, rgba, surface_generation)
    }

    fn enqueue_full_frame_chunks(
        &self,
        width: u16,
        height: u16,
        rgba: &[u8],
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let row_bytes = usize::from(width).saturating_mul(4);
        if row_bytes == 0 {
            return Err(AppError::Other(
                "Desktop realtime full-frame chunking requires a non-zero width".to_string(),
            ));
        }
        let rows_per_chunk = (DESKTOP_FRAME_CHUNK_BYTES / row_bytes).max(1);
        let total_len = u32::try_from(rgba.len()).map_err(|_| {
            AppError::Other(
                "Desktop realtime full-frame exceeds supported chunk length".to_string(),
            )
        })?;

        let mut guard = self
            .inner
            .state
            .lock()
            .map_err(|_| AppError::Other("Desktop realtime queue lock poisoned".to_string()))?;
        if guard.closed {
            return Err(AppError::Other(
                "Desktop realtime frame queue is closed".to_string(),
            ));
        }
        guard.ring.clear_renderables();

        for row_start in (0..usize::from(height)).step_by(rows_per_chunk) {
            let row_count = rows_per_chunk.min(usize::from(height) - row_start);
            let offset = row_start * row_bytes;
            let len = row_count * row_bytes;
            let chunk = DesktopFrameRecordV2::FullFrameChunk {
                width,
                height,
                total_len,
                offset: u32::try_from(offset).map_err(|_| {
                    AppError::Other(
                        "Desktop realtime full-frame chunk offset exceeds supported range"
                            .to_string(),
                    )
                })?,
                rgba: rgba[offset..offset + len].to_vec(),
            };
            self.push_owned_record(&mut guard, &chunk, surface_generation);
        }

        let end = DesktopFrameRecordV2::FrameEnd {
            frame_kind: DesktopFrameRecordKindV2::FullFrame,
        };
        self.push_owned_record(&mut guard, &end, surface_generation);
        let stats = guard.ring.stats();
        drop(guard);
        self.inner.notify.notify_one();
        Ok(stats)
    }

    fn enqueue_large_patch_batch_record(
        &self,
        record: &DesktopFrameRecordV2,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let DesktopFrameRecordV2::PatchBatch {
            surface_width,
            surface_height,
            patches,
        } = record
        else {
            return Err(AppError::Other(
                "Desktop realtime large patch enqueue expected patch-batch record".to_string(),
            ));
        };
        self.enqueue_patch_fragments(
            *surface_width,
            *surface_height,
            patches.as_slice(),
            surface_generation,
        )
    }

    fn enqueue_large_patch_batch_record_ref(
        &self,
        record: &DesktopFrameRecordRef<'_>,
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let DesktopFrameRecordRef::PatchBatch {
            surface_width,
            surface_height,
            patches,
        } = record
        else {
            return Err(AppError::Other(
                "Desktop realtime large patch enqueue expected patch-batch ref".to_string(),
            ));
        };
        let owned = patches
            .iter()
            .map(|patch| DesktopFramePatchRecordV2 {
                x: patch.x,
                y: patch.y,
                width: patch.width,
                height: patch.height,
                rgba: patch.rgba.to_vec(),
            })
            .collect::<Vec<_>>();
        self.enqueue_patch_fragments(*surface_width, *surface_height, &owned, surface_generation)
    }

    fn enqueue_patch_fragments(
        &self,
        surface_width: u16,
        surface_height: u16,
        patches: &[DesktopFramePatchRecordV2],
        surface_generation: u64,
    ) -> Result<DesktopFrameRingStats> {
        let mut guard = self
            .inner
            .state
            .lock()
            .map_err(|_| AppError::Other("Desktop realtime queue lock poisoned".to_string()))?;
        if guard.closed {
            return Err(AppError::Other(
                "Desktop realtime frame queue is closed".to_string(),
            ));
        }
        if guard.ring.has_pending_priority_renderable() {
            guard.ring.record_drop(1);
            return Ok(guard.ring.stats());
        }
        guard.ring.clear_patch_batches();

        let max_patch_payload = DESKTOP_FRAME_CHUNK_BYTES
            .saturating_sub(22 + 6 + 12)
            .max(1024);
        for patch in patches {
            let patch_row_bytes = usize::from(patch.width).saturating_mul(4);
            if patch_row_bytes == 0 {
                continue;
            }
            let rows_per_fragment = (max_patch_payload / patch_row_bytes).max(1);
            for row_start in (0..usize::from(patch.height)).step_by(rows_per_fragment) {
                let row_count = rows_per_fragment.min(usize::from(patch.height) - row_start);
                let offset = row_start * patch_row_bytes;
                let len = row_count * patch_row_bytes;
                let fragment = DesktopFrameRecordV2::PatchBatch {
                    surface_width,
                    surface_height,
                    patches: vec![DesktopFramePatchRecordV2 {
                        x: patch.x,
                        y: patch
                            .y
                            .saturating_add(u16::try_from(row_start).unwrap_or(u16::MAX)),
                        width: patch.width,
                        height: u16::try_from(row_count).unwrap_or(u16::MAX),
                        rgba: patch.rgba[offset..offset + len].to_vec(),
                    }],
                };
                self.push_owned_record(&mut guard, &fragment, surface_generation);
            }
        }
        let stats = guard.ring.stats();
        drop(guard);
        self.inner.notify.notify_one();
        Ok(stats)
    }

    fn push_owned_record(
        &self,
        guard: &mut DesktopRealtimeFrameQueueState,
        record: &DesktopFrameRecordV2,
        surface_generation: u64,
    ) {
        let next_sequence = guard.ring.next_sequence_hint();
        let data = DesktopFrameData::Owned {
            bytes: Bytes::from(record.encode(next_sequence, surface_generation)),
        };
        let descriptor = guard.ring.push(record.kind(), data);
        debug_assert_eq!(descriptor.sequence, next_sequence);
    }

    async fn next_frame(&self) -> Option<(DesktopFrameRingEntry, DesktopFrameRingStats)> {
        loop {
            let notified = {
                let mut guard = self.inner.state.lock().ok()?;
                if let Some(frame) = guard.ring.pop_front() {
                    let stats = guard.ring.stats();
                    return Some((frame, stats));
                }
                if guard.closed {
                    return None;
                }
                self.inner.notify.notified()
            };
            notified.await;
        }
    }

    fn send_frame(&self, frame: DesktopFrameRingEntry) -> Result<()> {
        self.inner
            .sender
            .send(DesktopRealtimeOutboundMessage::Binary(
                frame.data.into_bytes()?,
            ))
            .map_err(|_| AppError::Other("Desktop realtime frame channel closed".to_string()))
    }

    fn close(&self) {
        if let Ok(mut guard) = self.inner.state.lock() {
            guard.ring.clear();
            guard.closed = true;
        }
        self.inner.notify.notify_waiters();
    }
}

async fn run_frame_pump(
    attachments: Arc<DashMap<String, DesktopRealtimeAttachment>>,
    session_id: String,
    attachment: DesktopRealtimeAttachment,
) {
    while let Some((frame, stats)) = attachment.frame_queue.next_frame().await {
        attachment
            .session
            .sync_viewer_transport_metrics(stats.queue_depth, stats.backlog, stats.dropped_frames)
            .await;
        if attachment.frame_queue.send_frame(frame).is_err() {
            attachment.frame_queue.close();
            break;
        }
    }

    let is_current_attachment = attachments
        .get(&session_id)
        .map(|entry| entry.id == attachment.id)
        .unwrap_or(false);
    if is_current_attachment {
        let _ = attachments.remove(&session_id);
        attachment.session.update_viewer_attached(false).await;
    }
}

fn slot_backed_frame(
    pool: &DesktopFrameSlotPool,
    lease: DesktopFrameSlotLease,
) -> DesktopFrameData {
    DesktopFrameData::Slot {
        pool: pool.clone(),
        descriptor: lease.descriptor(),
        lease: Some(lease),
    }
}

#[cfg(test)]
mod tests {
    use tokio::sync::mpsc;
    use tokio::time::{timeout, Duration};

    use super::{DesktopRealtimeOutboundMessage, DesktopRealtimeSessionHub};
    use crate::protocols::shared::desktop::{
        DesktopCapabilities, DesktopConnectionState, DesktopFrameRecordV2,
        DesktopPerformanceProfile, DesktopProtocol, DesktopRemoteResizeMode, DesktopRendererInfo,
        DesktopSession, DesktopSessionHandle, DesktopSessionMetadata, DesktopSessionMetrics,
        DesktopTransportStats, DesktopViewerControlEventV2, DesktopWorkerState,
    };
    use crate::types::DesktopBandwidthMode;

    fn sample_session(session_id: &str) -> DesktopSessionHandle {
        DesktopSessionHandle::new(DesktopSession {
            metadata: DesktopSessionMetadata {
                session_id: session_id.to_string(),
                protocol: DesktopProtocol::Vnc,
                host: "127.0.0.1".to_string(),
                port: 5900,
                route_label: None,
                width: 1280,
                height: 720,
                fullscreen: false,
                display_paused: false,
                target_fps: 30,
                bandwidth_mode: DesktopBandwidthMode::Unlimited,
                bandwidth_limit_kib: 0,
                username: Some("viewer".to_string()),
                security: None,
                vnc_params: None,
                resolved_vnc_params: None,
            },
            state: DesktopConnectionState::Ready,
            capabilities: DesktopCapabilities {
                clipboard: true,
                remote_resize: true,
                remote_resize_mode: DesktopRemoteResizeMode::Protocol,
                viewer_scale: true,
                pointer_input: true,
                keyboard_input: true,
                local_drive_mapping: false,
                smart_acceleration: false,
            },
            metrics: DesktopSessionMetrics {
                started_at: 0,
                connected_at: Some(0),
                frame_count: 0,
                render_bytes: 0,
                last_frame_bytes: 0,
                average_frame_bytes: 0,
                average_fps: 0.0,
                reconnect_count: 0,
                error_count: 0,
            },
            profile: DesktopPerformanceProfile::WanBalanced,
            renderer: DesktopRendererInfo::default(),
            worker_state: DesktopWorkerState::Running,
            transport: DesktopTransportStats {
                viewer_attached: true,
                ..DesktopTransportStats::default()
            },
            negotiated_security: None,
            channel_states: vec![],
            surface_generation: 0,
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            last_runtime_error: None,
            last_failure_kind: None,
            action_required: None,
            clipboard_text: None,
            companion: crate::protocols::shared::desktop::DesktopCompanionState::default(),
            viewer_pressure_clear_streak: 0,
            last_frontend_dropped_frames: 0,
        })
    }

    #[tokio::test]
    async fn control_messages_are_forwarded_to_attached_viewer() {
        let hub = DesktopRealtimeSessionHub::default();
        let session = sample_session("session-control");
        let (sender, mut receiver) = mpsc::unbounded_channel();
        hub.attach("session-control".to_string(), session.clone(), sender);

        let event = DesktopViewerControlEventV2::status(
            session.snapshot().await,
            Some("runtime ready".to_string()),
        );
        hub.send_control("session-control", event).unwrap();

        let message = timeout(Duration::from_secs(1), receiver.recv())
            .await
            .unwrap()
            .unwrap();
        match message {
            DesktopRealtimeOutboundMessage::Control(event) => {
                assert_eq!(
                    event.kind,
                    crate::protocols::shared::desktop::DesktopViewerControlKind::Status
                );
                assert_eq!(event.message.as_deref(), Some("runtime ready"));
            }
            other => panic!("unexpected outbound message: {other:?}"),
        }
    }

    #[tokio::test]
    async fn frame_records_are_forwarded_as_binary_messages() {
        let hub = DesktopRealtimeSessionHub::default();
        let session = sample_session("session-frame");
        let (sender, mut receiver) = mpsc::unbounded_channel();
        hub.attach("session-frame".to_string(), session, sender);

        let record = DesktopFrameRecordV2::SurfaceReset {
            width: 1024,
            height: 768,
        };
        hub.send_frame_record("session-frame", &record)
            .await
            .unwrap();

        let message = timeout(Duration::from_secs(1), receiver.recv())
            .await
            .unwrap()
            .unwrap();
        match message {
            DesktopRealtimeOutboundMessage::Binary(bytes) => {
                assert_eq!(bytes.as_ref(), record.encode(1, 1).as_slice());
            }
            other => panic!("unexpected outbound message: {other:?}"),
        }
    }

    #[tokio::test]
    async fn oversized_full_frame_is_chunked_and_terminated() {
        let hub = DesktopRealtimeSessionHub::default();
        let session = sample_session("session-frame-chunked");
        let (sender, mut receiver) = mpsc::unbounded_channel();
        hub.attach("session-frame-chunked".to_string(), session, sender);

        let record = DesktopFrameRecordV2::FullFrame {
            width: 1024,
            height: 320,
            rgba: vec![7_u8; 1024 * 320 * 4],
        };
        hub.send_frame_record("session-frame-chunked", &record)
            .await
            .unwrap();

        let mut binary_payloads = Vec::new();
        loop {
            let message = timeout(Duration::from_secs(1), receiver.recv())
                .await
                .unwrap()
                .unwrap();
            match message {
                DesktopRealtimeOutboundMessage::Binary(bytes) => {
                    let kind_code = bytes.get(17).copied().unwrap_or_default();
                    binary_payloads.push(kind_code);
                    if kind_code == 6 {
                        break;
                    }
                }
                other => panic!("unexpected outbound message: {other:?}"),
            }
        }

        assert!(binary_payloads.len() > 1);
        assert_eq!(binary_payloads.last().copied(), Some(6));
        assert!(binary_payloads[..binary_payloads.len() - 1]
            .iter()
            .all(|kind_code| *kind_code == 3));
    }

    #[tokio::test]
    async fn latest_attachment_replaces_previous_viewer_for_same_session() {
        let hub = DesktopRealtimeSessionHub::default();
        let session = sample_session("session-replace");
        let (sender_a, mut receiver_a) = mpsc::unbounded_channel();
        let (sender_b, mut receiver_b) = mpsc::unbounded_channel();
        hub.attach("session-replace".to_string(), session.clone(), sender_a);
        hub.attach("session-replace".to_string(), session.clone(), sender_b);

        let event = DesktopViewerControlEventV2::metrics(session.snapshot().await);
        hub.send_control("session-replace", event).unwrap();

        let message = timeout(Duration::from_secs(1), receiver_b.recv())
            .await
            .unwrap()
            .unwrap();
        assert!(matches!(
            message,
            DesktopRealtimeOutboundMessage::Control(_)
        ));
        assert!(receiver_a.try_recv().is_err());
    }
}
