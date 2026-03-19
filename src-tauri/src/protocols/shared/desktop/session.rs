use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};

use dashmap::DashMap;
use tokio::sync::RwLock;

use crate::errors::{AppError, Result};
use crate::utils;

use super::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopConnectionState, DesktopPerformanceProfile,
    DesktopRendererInfo, DesktopSecurityMetadata, DesktopSessionMetadata, DesktopSessionMetrics,
    DesktopSessionSnapshot, DesktopTransportStats, DesktopWorkerState,
};

const VIEWER_BACKPRESSURE_DEGRADED_THRESHOLD: u32 = 8;
const VIEWER_BACKPRESSURE_RECOVERY_THRESHOLD: u32 = 2;

#[derive(Debug)]
pub struct DesktopSession {
    pub metadata: DesktopSessionMetadata,
    pub state: DesktopConnectionState,
    pub capabilities: DesktopCapabilities,
    pub metrics: DesktopSessionMetrics,
    pub profile: DesktopPerformanceProfile,
    pub renderer: DesktopRendererInfo,
    pub worker_state: DesktopWorkerState,
    pub transport: DesktopTransportStats,
    pub last_frame_seq: u64,
    pub last_frame_at: i64,
    pub last_error: Option<String>,
    pub clipboard_text: Option<String>,
}

#[derive(Debug, Clone)]
pub struct DesktopSessionHandle {
    inner: Arc<RwLock<DesktopSession>>,
    session_id: String,
}

#[derive(Debug, Clone, Default)]
pub struct DesktopSessionRegistry {
    sessions: Arc<DashMap<String, DesktopSessionHandle>>,
}

#[derive(Debug, Clone)]
pub struct DesktopEventSequence {
    seq: Arc<AtomicU64>,
}

impl Default for DesktopEventSequence {
    fn default() -> Self {
        Self {
            seq: Arc::new(AtomicU64::new(0)),
        }
    }
}

impl DesktopEventSequence {
    pub fn next(&self) -> u64 {
        self.seq.fetch_add(1, Ordering::SeqCst) + 1
    }
}

impl DesktopSession {
    pub fn snapshot(&self) -> DesktopSessionSnapshot {
        DesktopSessionSnapshot {
            metadata: self.metadata.clone(),
            state: self.state,
            capabilities: self.capabilities.clone(),
            metrics: self.metrics.clone(),
            profile: self.profile,
            renderer: self.renderer.clone(),
            worker_state: self.worker_state,
            transport: self.transport.clone(),
            last_frame_seq: self.last_frame_seq,
            last_frame_at: self.last_frame_at,
            last_error: self.last_error.clone(),
            clipboard_text: self.clipboard_text.clone(),
        }
    }
}

impl DesktopSessionHandle {
    pub fn new(session: DesktopSession) -> Self {
        let session_id = session.metadata.session_id.clone();
        Self {
            inner: Arc::new(RwLock::new(session)),
            session_id,
        }
    }

    pub async fn snapshot(&self) -> DesktopSessionSnapshot {
        self.inner.read().await.snapshot()
    }

    pub async fn update_state(&self, state: DesktopConnectionState, error: Option<String>) {
        let mut guard = self.inner.write().await;
        guard.state = state;
        guard.last_error = error;
        guard.worker_state = match state {
            DesktopConnectionState::Connecting => DesktopWorkerState::Starting,
            DesktopConnectionState::Ready => DesktopWorkerState::Running,
            DesktopConnectionState::Degraded => DesktopWorkerState::Degraded,
            DesktopConnectionState::Connected => DesktopWorkerState::Running,
            DesktopConnectionState::Reconnecting => DesktopWorkerState::Restarting,
            DesktopConnectionState::Disconnected => DesktopWorkerState::Stopped,
            DesktopConnectionState::Error => DesktopWorkerState::Error,
        };
    }

    pub async fn update_dimensions(&self, width: u16, height: u16) {
        let mut guard = self.inner.write().await;
        guard.metadata.width = width;
        guard.metadata.height = height;
    }

    pub async fn update_fullscreen(&self, fullscreen: bool) {
        let mut guard = self.inner.write().await;
        guard.metadata.fullscreen = fullscreen;
    }

    pub async fn update_display_paused(&self, display_paused: bool) {
        let mut guard = self.inner.write().await;
        guard.metadata.display_paused = display_paused;
    }

    pub async fn update_target_fps(&self, target_fps: u16) {
        let mut guard = self.inner.write().await;
        guard.metadata.target_fps = target_fps;
    }

    pub async fn update_bandwidth_mode(&self, bandwidth_mode: DesktopBandwidthMode) {
        let mut guard = self.inner.write().await;
        guard.metadata.bandwidth_mode = bandwidth_mode;
    }

    pub async fn update_bandwidth_limit_kib(&self, bandwidth_limit_kib: u32) {
        let mut guard = self.inner.write().await;
        guard.metadata.bandwidth_limit_kib = bandwidth_limit_kib;
    }

    pub async fn update_profile(&self, profile: DesktopPerformanceProfile) {
        let mut guard = self.inner.write().await;
        guard.profile = profile;
    }

    pub async fn update_clipboard(&self, clipboard: Option<String>) {
        let mut guard = self.inner.write().await;
        guard.clipboard_text = clipboard;
    }

    pub async fn update_security(&self, security: Option<DesktopSecurityMetadata>) {
        let mut guard = self.inner.write().await;
        guard.metadata.security = security;
    }

    pub async fn update_route_label(&self, route_label: Option<String>) {
        let mut guard = self.inner.write().await;
        guard.metadata.route_label = route_label;
    }

    pub async fn update_worker_state(&self, worker_state: DesktopWorkerState) {
        let mut guard = self.inner.write().await;
        guard.worker_state = worker_state;
    }

    pub async fn update_viewer_attached(&self, viewer_attached: bool) {
        let mut guard = self.inner.write().await;
        guard.transport.viewer_attached = viewer_attached;
        if !viewer_attached {
            guard.transport.queue_depth = 0;
            guard.transport.backlog = 0;
            guard.transport.viewer_queue_depth = 0;
        }
    }

    pub async fn update_worker_identity(
        &self,
        worker_id: String,
        worker_generation: u64,
        worker_runtime: String,
    ) {
        let mut guard = self.inner.write().await;
        guard.transport.worker_id = Some(worker_id);
        guard.transport.worker_generation = worker_generation;
        guard.transport.worker_runtime = Some(worker_runtime);
    }

    pub async fn touch_worker_heartbeat(&self, worker_heartbeat_at: i64) {
        let mut guard = self.inner.write().await;
        guard.transport.worker_heartbeat_at = Some(worker_heartbeat_at);
    }

    pub async fn clear_worker_identity(&self) {
        let mut guard = self.inner.write().await;
        guard.transport.worker_id = None;
        guard.transport.worker_runtime = None;
        guard.transport.worker_heartbeat_at = None;
    }

    pub async fn update_transport_backlog(&self, queue_depth: u32, backlog: u32) {
        let mut guard = self.inner.write().await;
        guard.transport.queue_depth = queue_depth;
        guard.transport.backlog = backlog;
    }

    pub async fn update_route_kind(&self, route_kind: String) {
        let mut guard = self.inner.write().await;
        if guard
            .transport
            .route_kind
            .as_ref()
            .is_some_and(|current| current != &route_kind)
        {
            guard.transport.route_switch_count =
                guard.transport.route_switch_count.saturating_add(1);
        }
        guard.transport.route_kind = Some(route_kind);
    }

    pub async fn update_network_quality(&self, rtt_ms: f64, jitter_ms: f64, loss_pct: f64) {
        let mut guard = self.inner.write().await;
        if rtt_ms >= 0.0 {
            guard.transport.rtt_ms = ewma(guard.transport.rtt_ms, rtt_ms);
        }
        if jitter_ms >= 0.0 {
            guard.transport.jitter_ms = ewma(guard.transport.jitter_ms, jitter_ms);
        }
        if loss_pct >= 0.0 {
            guard.transport.loss_pct = loss_pct;
        }
    }

    pub async fn mark_fec_recovered(&self, count: u64) {
        let mut guard = self.inner.write().await;
        guard.transport.fec_recover_count = guard.transport.fec_recover_count.saturating_add(count);
    }

    pub async fn sync_viewer_transport_metrics(
        &self,
        queue_depth: u32,
        backlog: u32,
        dropped_frames: u64,
    ) {
        let mut guard = self.inner.write().await;
        guard.transport.queue_depth = queue_depth;
        guard.transport.backlog = backlog;
        guard.transport.dropped_frames = guard.transport.dropped_frames.max(dropped_frames);
        sync_backpressure_worker_state(&mut guard);
    }

    pub async fn sync_frontend_viewer_metrics(
        &self,
        viewer_queue_depth: u32,
        viewer_dropped_frames: u64,
    ) {
        let mut guard = self.inner.write().await;
        guard.transport.viewer_queue_depth = viewer_queue_depth;
        guard.transport.viewer_dropped_frames = guard
            .transport
            .viewer_dropped_frames
            .max(viewer_dropped_frames);
        sync_backpressure_worker_state(&mut guard);
    }

    pub async fn sync_worker_transport_metrics(
        &self,
        queue_depth: u32,
        dropped_frames: u64,
        restart_count: u32,
    ) {
        let mut guard = self.inner.write().await;
        guard.transport.queue_depth = queue_depth;
        guard.transport.backlog = queue_depth;
        guard.transport.dropped_frames = guard.transport.dropped_frames.max(dropped_frames);
        guard.transport.restart_count = guard.transport.restart_count.max(restart_count);
        sync_backpressure_worker_state(&mut guard);
    }

    pub async fn mark_dropped_frame(&self, count: u64) {
        let mut guard = self.inner.write().await;
        guard.transport.dropped_frames += count;
    }

    pub async fn mark_ignored_input(&self) {
        let mut guard = self.inner.write().await;
        guard.transport.ignored_input_count = guard.transport.ignored_input_count.saturating_add(1);
    }

    pub async fn mark_deferred_control(&self) {
        let mut guard = self.inner.write().await;
        guard.transport.deferred_control_count =
            guard.transport.deferred_control_count.saturating_add(1);
    }

    pub async fn mark_stall(&self) {
        let mut guard = self.inner.write().await;
        guard.transport.stall_count += 1;
        guard.worker_state = DesktopWorkerState::Degraded;
    }

    pub async fn mark_connected(&self) {
        let mut guard = self.inner.write().await;
        guard.metrics.connected_at = Some(utils::unix_timestamp_ms() as i64);
        guard.worker_state = DesktopWorkerState::Running;
        guard.state = DesktopConnectionState::Ready;
    }

    pub async fn mark_frame(
        &self,
        bytes: u64,
        decode_ms: f64,
        upload_ms: f64,
        effective_encoding: Option<String>,
    ) {
        let mut guard = self.inner.write().await;
        let now = utils::unix_timestamp_ms() as i64;
        guard.last_frame_seq += 1;
        guard.last_frame_at = now;
        guard.metrics.frame_count += 1;
        guard.metrics.render_bytes += bytes;
        guard.metrics.last_frame_bytes = bytes;
        guard.metrics.average_frame_bytes = if guard.metrics.frame_count == 0 {
            0
        } else {
            guard.metrics.render_bytes / guard.metrics.frame_count
        };
        guard.metrics.average_fps = guard
            .metrics
            .connected_at
            .and_then(|connected_at| {
                let elapsed_ms = now.saturating_sub(connected_at);
                if elapsed_ms <= 0 {
                    None
                } else {
                    Some(guard.metrics.frame_count as f64 / (elapsed_ms as f64 / 1000.0))
                }
            })
            .unwrap_or(0.0);
        guard.transport.decode_ms_avg = ewma(guard.transport.decode_ms_avg, decode_ms);
        guard.transport.upload_ms_avg = ewma(guard.transport.upload_ms_avg, upload_ms);
        guard.transport.effective_fps = guard.metrics.average_fps;
        if let Some(encoding) = effective_encoding {
            guard.transport.effective_encoding = Some(encoding);
        }
        guard.worker_state = DesktopWorkerState::Running;
        sync_backpressure_worker_state(&mut guard);
    }

    pub async fn mark_reconnect_attempt(&self) {
        let mut guard = self.inner.write().await;
        guard.metrics.reconnect_count += 1;
        guard.transport.restart_count += 1;
        guard.worker_state = DesktopWorkerState::Restarting;
    }

    pub async fn mark_runtime_error(&self, message: Option<String>) {
        let mut guard = self.inner.write().await;
        guard.metrics.error_count += 1;
        guard.worker_state = DesktopWorkerState::Error;
        if let Some(message) = message {
            guard.last_error = Some(message);
        }
    }

    pub(crate) fn session_id_blocking(&self) -> String {
        self.session_id.clone()
    }
}

fn ewma(current: f64, next: f64) -> f64 {
    if next <= 0.0 {
        current
    } else if current <= 0.0 {
        next
    } else {
        current.mul_add(0.8, next * 0.2)
    }
}

fn sync_backpressure_worker_state(session: &mut DesktopSession) {
    if !matches!(
        session.state,
        DesktopConnectionState::Connected
            | DesktopConnectionState::Ready
            | DesktopConnectionState::Degraded
    ) {
        return;
    }

    let backend_backpressured = session.transport.queue_depth
        >= VIEWER_BACKPRESSURE_DEGRADED_THRESHOLD
        || session.transport.backlog >= VIEWER_BACKPRESSURE_DEGRADED_THRESHOLD;
    let frontend_backpressured =
        session.transport.viewer_queue_depth >= VIEWER_BACKPRESSURE_DEGRADED_THRESHOLD;

    if backend_backpressured || frontend_backpressured {
        session.worker_state = DesktopWorkerState::Degraded;
        session.state = DesktopConnectionState::Degraded;
        return;
    }

    let backend_recovered = session.transport.queue_depth <= VIEWER_BACKPRESSURE_RECOVERY_THRESHOLD
        && session.transport.backlog <= VIEWER_BACKPRESSURE_RECOVERY_THRESHOLD;
    let frontend_recovered =
        session.transport.viewer_queue_depth <= VIEWER_BACKPRESSURE_RECOVERY_THRESHOLD;

    if matches!(session.worker_state, DesktopWorkerState::Degraded)
        && backend_recovered
        && frontend_recovered
    {
        session.worker_state = DesktopWorkerState::Running;
        session.state = DesktopConnectionState::Ready;
    }
}

impl DesktopSessionRegistry {
    pub fn insert(&self, handle: DesktopSessionHandle) -> String {
        let session_id = handle.session_id_blocking();
        self.sessions.insert(session_id.clone(), handle);
        session_id
    }

    pub fn remove(&self, session_id: &str) -> Option<DesktopSessionHandle> {
        self.sessions.remove(session_id).map(|(_, handle)| handle)
    }

    pub fn get(&self, session_id: &str) -> Result<DesktopSessionHandle> {
        self.sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))
    }

    pub fn contains(&self, session_id: &str) -> bool {
        self.sessions.contains_key(session_id)
    }
}

#[cfg(test)]
mod tests {
    use super::{
        DesktopCapabilities, DesktopConnectionState, DesktopPerformanceProfile,
        DesktopRendererInfo, DesktopSession, DesktopSessionHandle, DesktopSessionMetadata,
        DesktopSessionMetrics, DesktopTransportStats, DesktopWorkerState,
    };
    use crate::protocols::shared::desktop::DesktopProtocol;
    use crate::types::DesktopBandwidthMode;

    fn sample_session() -> DesktopSessionHandle {
        DesktopSessionHandle::new(DesktopSession {
            metadata: DesktopSessionMetadata {
                session_id: "session-test".to_string(),
                protocol: DesktopProtocol::Vnc,
                host: "127.0.0.1".to_string(),
                port: 5900,
                route_label: None,
                width: 1280,
                height: 720,
                fullscreen: false,
                display_paused: false,
                target_fps: 60,
                bandwidth_mode: DesktopBandwidthMode::Unlimited,
                bandwidth_limit_kib: 0,
                username: Some("viewer".to_string()),
                security: None,
            },
            state: DesktopConnectionState::Connected,
            capabilities: DesktopCapabilities {
                clipboard: true,
                resize: true,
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
            profile: DesktopPerformanceProfile::Lan1080p60,
            renderer: DesktopRendererInfo::default(),
            worker_state: DesktopWorkerState::Running,
            transport: DesktopTransportStats {
                viewer_attached: true,
                ..DesktopTransportStats::default()
            },
            last_frame_seq: 0,
            last_frame_at: 0,
            last_error: None,
            clipboard_text: None,
        })
    }

    #[tokio::test]
    async fn detaching_viewer_clears_queue_metrics() {
        let session = sample_session();
        session.update_transport_backlog(7, 5).await;

        session.update_viewer_attached(false).await;

        let snapshot = session.snapshot().await;
        assert!(!snapshot.transport.viewer_attached);
        assert_eq!(snapshot.transport.queue_depth, 0);
        assert_eq!(snapshot.transport.backlog, 0);
    }

    #[tokio::test]
    async fn viewer_stats_keep_dropped_frames_monotonic() {
        let session = sample_session();
        session.sync_viewer_transport_metrics(6, 6, 4).await;
        session.sync_viewer_transport_metrics(2, 2, 1).await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.queue_depth, 2);
        assert_eq!(snapshot.transport.backlog, 2);
        assert_eq!(snapshot.transport.dropped_frames, 4);
    }

    #[tokio::test]
    async fn frontend_viewer_stats_keep_dropped_frames_monotonic() {
        let session = sample_session();
        session.sync_frontend_viewer_metrics(6, 4).await;
        session.sync_frontend_viewer_metrics(2, 1).await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.viewer_queue_depth, 2);
        assert_eq!(snapshot.transport.viewer_dropped_frames, 4);
    }

    #[tokio::test]
    async fn worker_transport_metrics_keep_drop_and_restart_counts_monotonic() {
        let session = sample_session();
        session.sync_worker_transport_metrics(5, 4, 2).await;
        session.sync_worker_transport_metrics(1, 1, 1).await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.queue_depth, 1);
        assert_eq!(snapshot.transport.backlog, 1);
        assert_eq!(snapshot.transport.dropped_frames, 4);
        assert_eq!(snapshot.transport.restart_count, 2);
    }

    #[tokio::test]
    async fn viewer_backpressure_transitions_worker_state_between_running_and_degraded() {
        let session = sample_session();

        session.sync_viewer_transport_metrics(9, 9, 0).await;
        assert_eq!(
            session.snapshot().await.worker_state,
            DesktopWorkerState::Degraded
        );

        session.sync_viewer_transport_metrics(1, 1, 0).await;
        assert_eq!(
            session.snapshot().await.worker_state,
            DesktopWorkerState::Running
        );
    }

    #[tokio::test]
    async fn frontend_viewer_backpressure_also_degrades_worker_state() {
        let session = sample_session();

        session.sync_frontend_viewer_metrics(9, 0).await;
        assert_eq!(
            session.snapshot().await.worker_state,
            DesktopWorkerState::Degraded
        );

        session.sync_frontend_viewer_metrics(1, 0).await;
        assert_eq!(
            session.snapshot().await.worker_state,
            DesktopWorkerState::Running
        );
    }

    #[tokio::test]
    async fn worker_identity_and_heartbeat_are_reflected_in_snapshot() {
        let session = sample_session();
        session
            .update_worker_identity("worker-1".to_string(), 3, "in-process".to_string())
            .await;
        session.touch_worker_heartbeat(1234).await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.worker_id.as_deref(), Some("worker-1"));
        assert_eq!(snapshot.transport.worker_generation, 3);
        assert_eq!(
            snapshot.transport.worker_runtime.as_deref(),
            Some("in-process")
        );
        assert_eq!(snapshot.transport.worker_heartbeat_at, Some(1234));
    }

    #[tokio::test]
    async fn clearing_worker_identity_preserves_generation_but_resets_live_worker_fields() {
        let session = sample_session();
        session
            .update_worker_identity("worker-1".to_string(), 3, "in-process".to_string())
            .await;
        session.touch_worker_heartbeat(1234).await;

        session.clear_worker_identity().await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.worker_generation, 3);
        assert_eq!(snapshot.transport.worker_id, None);
        assert_eq!(snapshot.transport.worker_runtime, None);
        assert_eq!(snapshot.transport.worker_heartbeat_at, None);
    }

    #[tokio::test]
    async fn ignored_and_deferred_control_counters_are_tracked() {
        let session = sample_session();
        session.mark_ignored_input().await;
        session.mark_ignored_input().await;
        session.mark_deferred_control().await;

        let snapshot = session.snapshot().await;
        assert_eq!(snapshot.transport.ignored_input_count, 2);
        assert_eq!(snapshot.transport.deferred_control_count, 1);
    }
}
