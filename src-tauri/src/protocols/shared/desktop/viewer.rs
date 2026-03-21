use std::fmt;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};

use dashmap::DashMap;
use tokio::sync::Notify;

use crate::errors::{AppError, Result};

use super::{
    DesktopFrameData, DesktopFrameRecordKindV2, DesktopFrameRecordV2, DesktopFrameRing,
    DesktopFrameRingEntry, DesktopFrameRingStats, DesktopFrameSlotPool, DesktopSessionHandle,
    DesktopViewerControlEventV2,
};

trait DesktopControlSink: Send + Sync {
    fn send(&self, event: DesktopViewerControlEventV2) -> Result<()>;
}

trait DesktopFrameSink: Send + Sync {
    fn send(&self, bytes: Vec<u8>) -> Result<()>;
}

struct FnDesktopControlSink<F>(F);

impl<F> DesktopControlSink for FnDesktopControlSink<F>
where
    F: Fn(DesktopViewerControlEventV2) -> Result<()> + Send + Sync + 'static,
{
    fn send(&self, event: DesktopViewerControlEventV2) -> Result<()> {
        (self.0)(event)
    }
}

struct FnDesktopFrameSink<F>(F);

impl<F> DesktopFrameSink for FnDesktopFrameSink<F>
where
    F: Fn(Vec<u8>) -> Result<()> + Send + Sync + 'static,
{
    fn send(&self, bytes: Vec<u8>) -> Result<()> {
        (self.0)(bytes)
    }
}

#[derive(Clone)]
pub struct DesktopControlChannel {
    inner: Arc<dyn DesktopControlSink>,
}

impl fmt::Debug for DesktopControlChannel {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("DesktopControlChannel(..)")
    }
}

impl DesktopControlChannel {
    pub fn new<F>(sender: F) -> Self
    where
        F: Fn(DesktopViewerControlEventV2) -> Result<()> + Send + Sync + 'static,
    {
        Self {
            inner: Arc::new(FnDesktopControlSink(sender)),
        }
    }

    pub fn from_tauri(channel: tauri::ipc::Channel<DesktopViewerControlEventV2>) -> Self {
        Self::new(move |event| {
            channel.send(event).map_err(|error| {
                AppError::Other(format!("Send desktop viewer control event failed: {error}"))
            })
        })
    }

    pub fn send(&self, event: DesktopViewerControlEventV2) -> Result<()> {
        self.inner.send(event)
    }
}

#[derive(Clone)]
pub struct DesktopFrameChannel {
    inner: Arc<dyn DesktopFrameSink>,
}

impl fmt::Debug for DesktopFrameChannel {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("DesktopFrameChannel(..)")
    }
}

impl DesktopFrameChannel {
    pub fn new<F>(sender: F) -> Self
    where
        F: Fn(Vec<u8>) -> Result<()> + Send + Sync + 'static,
    {
        Self {
            inner: Arc::new(FnDesktopFrameSink(sender)),
        }
    }

    pub fn from_tauri(channel: tauri::ipc::Channel<tauri::ipc::Response>) -> Self {
        Self::new(move |bytes| {
            channel
                .send(tauri::ipc::Response::new(bytes))
                .map_err(|error| {
                    AppError::Other(format!("Send desktop viewer frame failed: {error}"))
                })
        })
    }

    pub fn send(&self, bytes: Vec<u8>) -> Result<()> {
        self.inner.send(bytes)
    }
}

const DESKTOP_FRAME_SLOT_COUNT: usize = 4;
const DESKTOP_FRAME_SLOT_CAPACITY: usize = 16 * 1024 * 1024;
const DESKTOP_MAX_PENDING_FRAME_RECORDS: usize = 8;

#[derive(Clone)]
struct DesktopViewerAttachment {
    id: u64,
    session: DesktopSessionHandle,
    control_channel: DesktopControlChannel,
    frame_queue: DesktopViewerFrameQueue,
}

#[derive(Clone)]
struct DesktopViewerFrameQueue {
    inner: Arc<DesktopViewerFrameQueueInner>,
}

struct DesktopViewerFrameQueueInner {
    frame_channel: DesktopFrameChannel,
    state: Mutex<DesktopViewerFrameQueueState>,
    notify: Notify,
}

#[derive(Debug)]
struct DesktopViewerFrameQueueState {
    ring: DesktopFrameRing,
    closed: bool,
}

#[derive(Clone)]
pub struct DesktopViewerRegistry {
    attachments: Arc<DashMap<String, DesktopViewerAttachment>>,
    frame_slots: Option<DesktopFrameSlotPool>,
    next_attachment_id: Arc<AtomicU64>,
}

impl fmt::Debug for DesktopViewerRegistry {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("DesktopViewerRegistry")
            .field("attachment_count", &self.attachments.len())
            .field("frame_slot_pool", &self.frame_slots.is_some())
            .finish()
    }
}

impl DesktopViewerRegistry {
    pub fn new() -> Self {
        Self {
            attachments: Arc::new(DashMap::new()),
            frame_slots: DesktopFrameSlotPool::new(
                DESKTOP_FRAME_SLOT_COUNT,
                DESKTOP_FRAME_SLOT_CAPACITY,
            )
            .ok(),
            next_attachment_id: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn attach(
        &self,
        session_id: String,
        session: DesktopSessionHandle,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) {
        let attachment = DesktopViewerAttachment {
            id: self.next_attachment_id.fetch_add(1, Ordering::SeqCst) + 1,
            session,
            control_channel,
            frame_queue: DesktopViewerFrameQueue::new(frame_channel),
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
        attachment.control_channel.send(event)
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
        let data = self.encode_record(record);
        let stats = attachment.frame_queue.enqueue(record.kind(), data)?;
        attachment
            .session
            .sync_viewer_transport_metrics(stats.queue_depth, stats.backlog, stats.dropped_frames)
            .await;
        Ok(())
    }

    pub async fn send_frame_bytes(
        &self,
        session_id: &str,
        kind: DesktopFrameRecordKindV2,
        payload: Vec<u8>,
    ) -> Result<()> {
        let attachment = self
            .attachments
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let stats = attachment
            .frame_queue
            .enqueue(kind, DesktopFrameData::Owned(payload))?;
        attachment
            .session
            .sync_viewer_transport_metrics(stats.queue_depth, stats.backlog, stats.dropped_frames)
            .await;
        Ok(())
    }

    fn encode_record(&self, record: &DesktopFrameRecordV2) -> DesktopFrameData {
        if let Some(pool) = &self.frame_slots {
            let encoded_len = record.encoded_len();
            if let Ok(lease) = pool.try_write_with(encoded_len, |buffer| record.encode_into(buffer))
            {
                return DesktopFrameData::Slot {
                    pool: pool.clone(),
                    lease: Some(lease),
                    descriptor: lease.descriptor(),
                };
            }
        }

        DesktopFrameData::Owned(record.encode())
    }
}

impl Default for DesktopViewerRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl fmt::Debug for DesktopViewerFrameQueue {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let stats = self
            .inner
            .state
            .lock()
            .map(|guard| guard.ring.stats())
            .unwrap_or_default();
        formatter
            .debug_struct("DesktopViewerFrameQueue")
            .field("queue_depth", &stats.queue_depth)
            .field("backlog", &stats.backlog)
            .field("dropped_frames", &stats.dropped_frames)
            .finish()
    }
}

impl DesktopViewerFrameQueue {
    fn new(frame_channel: DesktopFrameChannel) -> Self {
        Self {
            inner: Arc::new(DesktopViewerFrameQueueInner {
                frame_channel,
                state: Mutex::new(DesktopViewerFrameQueueState {
                    ring: DesktopFrameRing::new(DESKTOP_MAX_PENDING_FRAME_RECORDS),
                    closed: false,
                }),
                notify: Notify::new(),
            }),
        }
    }

    fn enqueue(
        &self,
        kind: DesktopFrameRecordKindV2,
        data: DesktopFrameData,
    ) -> Result<DesktopFrameRingStats> {
        let stats = {
            let mut guard =
                self.inner.state.lock().map_err(|_| {
                    AppError::Other("Desktop viewer queue lock poisoned".to_string())
                })?;
            if guard.closed {
                return Err(AppError::Other(
                    "Desktop viewer frame queue is closed".to_string(),
                ));
            }
            let _ = guard.ring.push(kind, data);
            guard.ring.stats()
        };
        self.inner.notify.notify_one();
        Ok(stats)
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
        self.inner.frame_channel.send(frame.data.into_bytes()?)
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
    attachments: Arc<DashMap<String, DesktopViewerAttachment>>,
    session_id: String,
    attachment: DesktopViewerAttachment,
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

#[cfg(test)]
mod tests {
    use super::{DesktopFrameChannel, DesktopViewerFrameQueue};
    use crate::protocols::shared::desktop::{
        DesktopFrameData, DesktopFrameRecordKindV2, DesktopFrameSlotPool,
    };

    fn slot_frame(pool: &DesktopFrameSlotPool, bytes: &[u8]) -> DesktopFrameData {
        let lease = pool
            .try_write_with(bytes.len(), |buffer| {
                buffer[..bytes.len()].copy_from_slice(bytes);
                bytes.len()
            })
            .unwrap();
        DesktopFrameData::Slot {
            pool: pool.clone(),
            descriptor: lease.descriptor(),
            lease: Some(lease),
        }
    }

    #[test]
    fn closing_queue_releases_slot_backed_frames() {
        let pool = DesktopFrameSlotPool::new(1, 16).unwrap();
        let queue = DesktopViewerFrameQueue::new(DesktopFrameChannel::new(|_| Ok(())));
        queue
            .enqueue(
                DesktopFrameRecordKindV2::FullFrame,
                slot_frame(&pool, b"abc"),
            )
            .unwrap();
        assert_eq!(pool.available_slots(), 0);

        queue.close();

        assert_eq!(pool.available_slots(), 1);
    }
}
