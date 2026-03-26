use serde::{Deserialize, Serialize};

use crate::protocols::shared::desktop::DesktopPerformanceProfile;
use crate::types::ConnectionProtocol;

pub const DESKTOP_LAUNCH_CONTEXT_ENV: &str = "MSHELLX_DESKTOP_LAUNCH_CONTEXT_B64";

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
pub struct DesktopVncFingerprintRequest {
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

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProfileRequest {
    pub session_id: String,
    pub profile: DesktopPerformanceProfile,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProcessLaunchContextDto {
    pub connection_id: String,
    pub protocol: ConnectionProtocol,
    pub preferred_title: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProcessSpawnRequest {
    pub launch_context: DesktopProcessLaunchContextDto,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopProcessSpawnResultDto {
    pub pid: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionOpenConnectionRequest {
    pub connection_id: String,
    pub protocol: ConnectionProtocol,
    pub password_override: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionViewerConfigDto {
    pub launch_window_mode: String,
    pub scaling_mode: String,
    pub scale_percent: u16,
    pub preserve_aspect_ratio: bool,
    pub key_passthrough: bool,
    pub view_only: bool,
    pub map_clipboard: bool,
    pub shared_session: bool,
    pub cursor_mode: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSessionDescriptorDto {
    pub session_id: String,
    pub protocol: ConnectionProtocol,
    pub connection_id: String,
    pub host: String,
    pub port: u16,
    pub display_name: String,
    pub viewer: Option<DesktopSessionViewerConfigDto>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopReconnectRequest {
    pub session_id: String,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        DesktopBandwidthMode, DesktopBandwidthModeRequest, DesktopRefreshRequest,
        DesktopSessionDescriptorDto, DesktopSessionViewerConfigDto,
    };
    use crate::types::ConnectionProtocol;

    #[test]
    fn contract_desktop_bandwidth_request_serializes_stably() {
        let request = DesktopBandwidthModeRequest {
            session_id: "desktop-1".to_string(),
            bandwidth_mode: DesktopBandwidthMode::Manual,
            bandwidth_limit_kib: Some(4096),
        };

        let encoded =
            serde_json::to_value(request).expect("desktop bandwidth request should encode");

        assert_eq!(encoded["sessionId"], json!("desktop-1"));
        assert_eq!(encoded["bandwidthMode"], json!("manual"));
        assert_eq!(encoded["bandwidthLimitKib"], json!(4096));
    }

    #[test]
    fn contract_desktop_refresh_request_deserializes_optional_full_flag() {
        let decoded: DesktopRefreshRequest = serde_json::from_value(json!({
            "sessionId": "desktop-2",
            "full": true
        }))
        .expect("desktop refresh request should decode");

        assert_eq!(decoded.session_id, "desktop-2");
        assert_eq!(decoded.full, Some(true));
    }

    #[test]
    fn contract_desktop_session_descriptor_serializes_viewer_config() {
        let descriptor = DesktopSessionDescriptorDto {
            session_id: "desktop-3".to_string(),
            protocol: ConnectionProtocol::Vnc,
            connection_id: "conn-3".to_string(),
            host: "10.0.0.9".to_string(),
            port: 5901,
            display_name: "VNC".to_string(),
            viewer: Some(DesktopSessionViewerConfigDto {
                launch_window_mode: "maximized".to_string(),
                scaling_mode: "custom".to_string(),
                scale_percent: 150,
                preserve_aspect_ratio: true,
                key_passthrough: false,
                view_only: true,
                map_clipboard: true,
                shared_session: false,
                cursor_mode: "remote".to_string(),
            }),
        };

        let encoded = serde_json::to_value(descriptor).expect("descriptor should encode");

        assert_eq!(encoded["sessionId"], json!("desktop-3"));
        assert_eq!(encoded["viewer"]["launchWindowMode"], json!("maximized"));
        assert_eq!(encoded["viewer"]["scalePercent"], json!(150));
        assert_eq!(encoded["viewer"]["viewOnly"], json!(true));
    }
}
