use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::DesktopBandwidthMode;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DesktopProtocol {
    Rdp,
    Vnc,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopConnectionState {
    Connecting,
    Ready,
    Degraded,
    Connected,
    Reconnecting,
    Disconnected,
    Error,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopPerformanceProfile {
    Lan1080p60,
    Qhd60,
    WanBalanced,
}

impl Default for DesktopPerformanceProfile {
    fn default() -> Self {
        Self::WanBalanced
    }
}

impl DesktopPerformanceProfile {
    pub fn label(&self) -> &'static str {
        match self {
            Self::Lan1080p60 => "lan1080p60",
            Self::Qhd60 => "qhd60",
            Self::WanBalanced => "wanBalanced",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopWorkerState {
    Starting,
    Running,
    Degraded,
    Restarting,
    Stopped,
    Error,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DesktopViewerPressureState {
    Healthy,
    Recovering,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DesktopFailureKind {
    Auth,
    Trust,
    Transport,
    Protocol,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopRecoveryAction {
    PromptPassword,
    ApproveFingerprint,
    ImportCustomCa,
    ManualRetry,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopCapabilities {
    pub clipboard: bool,
    pub remote_resize: bool,
    pub viewer_scale: bool,
    pub pointer_input: bool,
    pub keyboard_input: bool,
    pub local_drive_mapping: bool,
    pub smart_acceleration: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionMetadata {
    pub session_id: String,
    pub protocol: DesktopProtocol,
    pub host: String,
    pub port: u16,
    pub route_label: Option<String>,
    pub width: u16,
    pub height: u16,
    pub fullscreen: bool,
    pub display_paused: bool,
    pub target_fps: u16,
    pub bandwidth_mode: DesktopBandwidthMode,
    pub bandwidth_limit_kib: u32,
    pub username: Option<String>,
    pub security: Option<DesktopSecurityMetadata>,
    pub vnc_params: Option<Value>,
    pub resolved_vnc_params: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSecurityMetadata {
    pub transport: String,
    pub security_label: String,
    pub tls_mode: Option<String>,
    pub tls_active: bool,
    pub tls_server_name: Option<String>,
    pub tls_protocol_version: Option<String>,
    pub tls_cipher_suite: Option<String>,
    pub tls_validation: Option<String>,
    pub peer_certificate_count: u16,
    pub peer_certificate_fingerprint_sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopEndpointTarget {
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRendererInfo {
    pub engine: String,
    pub renderer: String,
    pub transport: String,
    pub pixel_format: String,
    pub gpu_accelerated: bool,
    pub rust_zero_copy_pipeline: bool,
}

impl Default for DesktopRendererInfo {
    fn default() -> Self {
        Self {
            engine: "desktop-engine-v2".to_string(),
            renderer: "webgl2".to_string(),
            transport: "desktop-websocket-binary".to_string(),
            pixel_format: "rgba8888".to_string(),
            gpu_accelerated: true,
            rust_zero_copy_pipeline: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopTransportStats {
    pub queue_depth: u32,
    pub viewer_queue_depth: u32,
    pub dropped_frames: u64,
    pub viewer_dropped_frames: u64,
    pub worker_generation: u64,
    pub worker_id: Option<String>,
    pub worker_runtime: Option<String>,
    pub worker_heartbeat_at: Option<i64>,
    pub decode_ms_avg: f64,
    pub upload_ms_avg: f64,
    pub effective_encoding: Option<String>,
    pub viewer_renderer_backend: Option<String>,
    pub viewer_pressure_state: DesktopViewerPressureState,
    pub effective_fps: f64,
    pub restart_count: u32,
    pub backlog: u32,
    pub stall_count: u32,
    pub viewer_attached: bool,
    pub route_kind: Option<String>,
    pub route_switch_count: u32,
    pub rtt_ms: f64,
    pub jitter_ms: f64,
    pub loss_pct: f64,
    pub fec_recover_count: u64,
    pub ignored_input_count: u64,
    pub deferred_control_count: u64,
}

impl Default for DesktopTransportStats {
    fn default() -> Self {
        Self {
            queue_depth: 0,
            viewer_queue_depth: 0,
            dropped_frames: 0,
            viewer_dropped_frames: 0,
            worker_generation: 0,
            worker_id: None,
            worker_runtime: None,
            worker_heartbeat_at: None,
            decode_ms_avg: 0.0,
            upload_ms_avg: 0.0,
            effective_encoding: None,
            viewer_renderer_backend: None,
            viewer_pressure_state: DesktopViewerPressureState::Healthy,
            effective_fps: 0.0,
            restart_count: 0,
            backlog: 0,
            stall_count: 0,
            viewer_attached: false,
            route_kind: None,
            route_switch_count: 0,
            rtt_ms: 0.0,
            jitter_ms: 0.0,
            loss_pct: 0.0,
            fec_recover_count: 0,
            ignored_input_count: 0,
            deferred_control_count: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopCursorMetadata {
    pub x: u16,
    pub y: u16,
    pub hotspot_x: u16,
    pub hotspot_y: u16,
    pub width: u16,
    pub height: u16,
    pub visible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRouteState {
    pub kind: Option<String>,
    pub label: Option<String>,
    pub switch_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopChannelState {
    pub name: String,
    pub enabled: bool,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionSnapshot {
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
    pub route_state: DesktopRouteState,
    pub surface_generation: u64,
    pub last_frame_seq: u64,
    pub last_frame_at: i64,
    pub last_error: Option<String>,
    pub last_failure_kind: Option<DesktopFailureKind>,
    pub action_required: Option<DesktopRecoveryAction>,
    pub clipboard_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionMetrics {
    pub started_at: i64,
    pub connected_at: Option<i64>,
    pub frame_count: u64,
    pub render_bytes: u64,
    pub last_frame_bytes: u64,
    pub average_frame_bytes: u64,
    pub average_fps: f64,
    pub reconnect_count: u32,
    pub error_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopFramePatch {
    pub x: u16,
    pub y: u16,
    pub width: u16,
    pub height: u16,
    pub mime: String,
    pub data: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopEventPayload {
    pub version: u8,
    pub seq: u64,
    pub session_id: String,
    pub protocol: DesktopProtocol,
    pub kind: &'static str,
    pub state: Option<DesktopConnectionState>,
    pub mime: Option<String>,
    pub data: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub message: Option<String>,
    pub clipboard: Option<String>,
    pub patches: Option<Vec<DesktopFramePatch>>,
    pub capabilities: Option<DesktopCapabilities>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DesktopViewerControlKind {
    Snapshot,
    Status,
    Metrics,
    Capability,
    Trust,
    Clipboard,
    Bell,
    WorkerState,
    Cursor,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopViewerControlEventV2 {
    pub version: u8,
    pub session_id: String,
    pub protocol: DesktopProtocol,
    pub kind: DesktopViewerControlKind,
    pub state: Option<DesktopConnectionState>,
    pub message: Option<String>,
    pub snapshot: Option<DesktopSessionSnapshot>,
    pub capabilities: Option<DesktopCapabilities>,
    pub trust: Option<DesktopSecurityMetadata>,
    pub clipboard: Option<String>,
    pub worker_state: Option<DesktopWorkerState>,
    pub renderer: Option<DesktopRendererInfo>,
    pub transport: Option<DesktopTransportStats>,
    pub cursor: Option<DesktopCursorMetadata>,
}

impl DesktopViewerControlEventV2 {
    pub fn snapshot(snapshot: DesktopSessionSnapshot) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Snapshot,
            state: Some(snapshot.state),
            message: snapshot.last_error.clone(),
            capabilities: Some(snapshot.capabilities.clone()),
            trust: snapshot.metadata.security.clone(),
            clipboard: snapshot.clipboard_text.clone(),
            worker_state: Some(snapshot.worker_state),
            renderer: Some(snapshot.renderer.clone()),
            transport: Some(snapshot.transport.clone()),
            cursor: None,
            snapshot: Some(snapshot),
        }
    }

    pub fn status(snapshot: DesktopSessionSnapshot, message: Option<String>) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Status,
            state: Some(snapshot.state),
            message,
            capabilities: Some(snapshot.capabilities.clone()),
            trust: snapshot.metadata.security.clone(),
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: Some(snapshot.renderer.clone()),
            transport: Some(snapshot.transport.clone()),
            cursor: None,
            snapshot: Some(snapshot),
        }
    }

    pub fn metrics(snapshot: DesktopSessionSnapshot) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Metrics,
            state: Some(snapshot.state),
            message: None,
            capabilities: None,
            trust: None,
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: Some(snapshot.renderer.clone()),
            transport: Some(snapshot.transport.clone()),
            cursor: None,
            snapshot: Some(snapshot),
        }
    }

    pub fn clipboard(snapshot: DesktopSessionSnapshot, clipboard: Option<String>) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Clipboard,
            state: Some(snapshot.state),
            message: None,
            capabilities: None,
            trust: None,
            clipboard,
            worker_state: Some(snapshot.worker_state),
            renderer: None,
            transport: None,
            cursor: None,
            snapshot: None,
        }
    }

    pub fn bell(snapshot: DesktopSessionSnapshot, message: Option<String>) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Bell,
            state: Some(snapshot.state),
            message,
            capabilities: None,
            trust: None,
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: None,
            transport: None,
            cursor: None,
            snapshot: None,
        }
    }

    pub fn trust(snapshot: DesktopSessionSnapshot) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Trust,
            state: Some(snapshot.state),
            message: None,
            capabilities: None,
            trust: snapshot.metadata.security.clone(),
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: Some(snapshot.renderer.clone()),
            transport: None,
            cursor: None,
            snapshot: Some(snapshot),
        }
    }

    pub fn worker_state(snapshot: DesktopSessionSnapshot, message: Option<String>) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::WorkerState,
            state: Some(snapshot.state),
            message,
            capabilities: None,
            trust: None,
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: Some(snapshot.renderer.clone()),
            transport: Some(snapshot.transport.clone()),
            cursor: None,
            snapshot: Some(snapshot),
        }
    }

    pub fn cursor(snapshot: DesktopSessionSnapshot, cursor: DesktopCursorMetadata) -> Self {
        Self {
            version: 2,
            session_id: snapshot.metadata.session_id.clone(),
            protocol: snapshot.metadata.protocol,
            kind: DesktopViewerControlKind::Cursor,
            state: Some(snapshot.state),
            message: None,
            capabilities: None,
            trust: None,
            clipboard: None,
            worker_state: Some(snapshot.worker_state),
            renderer: None,
            transport: None,
            cursor: Some(cursor),
            snapshot: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct DesktopConnectionRequest {
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub proxy: Option<super::DesktopProxyOptions>,
    pub strict_remote_identity: bool,
    pub tls_server_name: Option<String>,
    pub tls_validation: String,
    pub width: u16,
    pub height: u16,
    pub fullscreen: bool,
    pub target_fps: u16,
    pub dynamic_resize: bool,
    pub bandwidth_mode: DesktopBandwidthMode,
    pub bandwidth_limit_kib: u32,
    pub profile: DesktopPerformanceProfile,
    pub clipboard: bool,
    pub local_drive_mapping: bool,
    pub printer_redirect: bool,
    pub smart_acceleration: bool,
    pub auto_reconnect: bool,
    pub connect_timeout_ms: u32,
    pub health_check_ms: u32,
    pub backup_targets: Vec<DesktopEndpointTarget>,
    pub transport_priority: Vec<String>,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: Vec<String>,
    pub turn_servers: Vec<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}
