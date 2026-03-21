use serde::{Deserialize, Serialize};

use tauri::ipc::JavaScriptChannelId;

use crate::protocols::shared::desktop::{DesktopConnectionState, DesktopPerformanceProfile};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DesktopBandwidthMode {
    Unlimited,
    Manual,
    Auto,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPointerRequest {
    pub session_id: String,
    pub x: u16,
    pub y: u16,
    pub buttons: u8,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopKeyRequest {
    pub session_id: String,
    pub key: String,
    pub down: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopClipboardRequest {
    pub session_id: String,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopResizeRequest {
    pub session_id: String,
    pub width: u16,
    pub height: u16,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopFullscreenRequest {
    pub session_id: String,
    pub fullscreen: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRefreshRequest {
    pub session_id: String,
    pub full: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopVncCertificateRequest {
    pub session_id: String,
    pub fingerprint_sha256: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopVncCustomCaImportRequest {
    pub session_id: String,
    pub display_name: String,
    pub certificate_base64: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopDisplayPauseRequest {
    pub session_id: String,
    pub paused: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopTargetFpsRequest {
    pub session_id: String,
    pub target_fps: u16,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopBandwidthModeRequest {
    pub session_id: String,
    pub bandwidth_mode: DesktopBandwidthMode,
    pub bandwidth_limit_kib: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopViewerStatsRequest {
    pub session_id: String,
    pub queued_records: u32,
    pub dropped_records: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopViewerAttachRequest {
    pub session_id: String,
    pub control_channel: JavaScriptChannelId,
    pub frame_channel: JavaScriptChannelId,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopViewerDetachRequest {
    pub session_id: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProfileRequest {
    pub session_id: String,
    pub profile: DesktopPerformanceProfile,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopReconnectRequest {
    pub session_id: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRouteProbeRequest {
    pub session_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRouteProbeResult {
    pub session_id: String,
    pub state: DesktopConnectionState,
    pub route_label: Option<String>,
    pub route_kind: Option<String>,
    pub route_switch_count: u32,
    pub rtt_ms: f64,
    pub jitter_ms: f64,
    pub loss_pct: f64,
    pub fec_recover_count: u64,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DesktopTransferDirection {
    Upload,
    Download,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopTransferFileRequest {
    pub session_id: String,
    pub side_channel_session_id: Option<String>,
    pub direction: DesktopTransferDirection,
    pub local_path: String,
    pub remote_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopTransferFileResult {
    pub session_id: String,
    pub transfer_session_id: String,
    pub direction: DesktopTransferDirection,
    pub route: String,
}
