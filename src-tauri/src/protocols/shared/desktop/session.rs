use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};

use dashmap::DashMap;
use tokio::sync::RwLock;

use crate::errors::{AppError, Result};
use crate::utils;

use super::{
    DesktopBandwidthMode, DesktopCapabilities, DesktopChannelState, DesktopConnectionState,
    DesktopFrameRecordKindV2, DesktopPerformanceProfile, DesktopRendererInfo,
    DesktopRouteState, DesktopSecurityMetadata, DesktopSessionMetadata, DesktopSessionMetrics,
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
    pub negotiated_security: Option<String>,
    pub channel_states: Vec<DesktopChannelState>,
    pub surface_generation: u64,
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
            negotiated_security: self.negotiated_security.clone(),
            channel_states: self.channel_states.clone(),
            route_state: DesktopRouteState {
                kind: self.transport.route_kind.clone(),
                label: self.metadata.route_label.clone(),
                switch_count: self.transport.route_switch_count,
            },
            surface_generation: self.surface_generation,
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
        if let Some(error) = error {
            guard.last_error = Some(error);
        }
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

    pub async fn update_endpoint(&self, host: String, port: u16) {
        let mut guard = self.inner.write().await;
        guard.metadata.host = host;
        guard.metadata.port = port;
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
        guard.negotiated_security = security
            .as_ref()
            .map(|value| value.security_label.clone());
        guard.metadata.security = security;
    }

    pub async fn update_channel_states(&self, channel_states: Vec<DesktopChannelState>) {
        let mut guard = self.inner.write().await;
        guard.channel_states = channel_states;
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

    pub async fn surface_generation_for_record(
        &self,
        kind: DesktopFrameRecordKindV2,
    ) -> u64 {
        let mut guard = self.inner.write().await;
        if matches!(kind, DesktopFrameRecordKindV2::SurfaceReset) {
            guard.surface_generation = guard.surface_generation.saturating_add(1);
        }
        guard.surface_generation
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
        guard.metrics.frame_count = 0;
        guard.metrics.render_bytes = 0;
        guard.metrics.last_frame_bytes = 0;
        guard.metrics.average_frame_bytes = 0;
        guard.metrics.average_fps = 0.0;
        guard.transport.effective_fps = 0.0;
        guard.last_error = None;
        guard.surface_generation = 0;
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
#[path = "session_tests.rs"]
mod tests;
