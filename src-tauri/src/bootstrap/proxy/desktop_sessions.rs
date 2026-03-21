use base64::Engine as _;
use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::application::DesktopConnectRequest;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopFrameChannel, DesktopPerformanceProfile,
    DesktopSessionSnapshot,
};
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustApprovalRecord};
use crate::types::{
    DesktopRouteProbeResult, DesktopTransferFileRequest, DesktopTransferFileResult,
};

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct DesktopSessionsProxyService {
    client: Arc<DaemonClient>,
}

impl DesktopSessionsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn open(
        &self,
        locale: ApiLocale,
        request: DesktopConnectRequest,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_open",
            json!({ "request": request }),
        )
    }

    pub async fn attach_viewer(
        &self,
        locale: ApiLocale,
        session_id: &str,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<ApiResponse<()>> {
        self.client
            .attach_desktop_viewer(locale, session_id, control_channel, frame_channel)?;
        Ok(ApiResponse::empty())
    }

    pub async fn detach_viewer(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_detach_viewer",
            json!({ "request": { "sessionId": session_id } }),
        )
    }

    pub async fn send_pointer(
        &self,
        locale: ApiLocale,
        session_id: &str,
        x: u16,
        y: u16,
        buttons: u8,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_send_pointer",
            json!({ "request": { "sessionId": session_id, "x": x, "y": y, "buttons": buttons } }),
        )
    }

    pub async fn send_key(
        &self,
        locale: ApiLocale,
        session_id: &str,
        key: &str,
        down: bool,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_send_key",
            json!({ "request": { "sessionId": session_id, "key": key, "down": down } }),
        )
    }

    pub async fn set_clipboard(
        &self,
        locale: ApiLocale,
        session_id: &str,
        text: Option<String>,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_set_clipboard",
            json!({ "request": { "sessionId": session_id, "text": text } }),
        )
    }

    pub async fn resize(
        &self,
        locale: ApiLocale,
        session_id: &str,
        width: u16,
        height: u16,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_resize",
            json!({ "request": { "sessionId": session_id, "width": width, "height": height } }),
        )
    }

    pub async fn refresh(
        &self,
        locale: ApiLocale,
        session_id: &str,
        full: bool,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_refresh",
            json!({ "request": { "sessionId": session_id, "full": full } }),
        )
    }

    pub async fn set_fullscreen(
        &self,
        locale: ApiLocale,
        session_id: &str,
        fullscreen: bool,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_set_fullscreen",
            json!({ "request": { "sessionId": session_id, "fullscreen": fullscreen } }),
        )
    }

    pub async fn set_display_paused(
        &self,
        locale: ApiLocale,
        session_id: &str,
        paused: bool,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_set_display_paused",
            json!({ "request": { "sessionId": session_id, "paused": paused } }),
        )
    }

    pub async fn set_profile(
        &self,
        locale: ApiLocale,
        session_id: &str,
        profile: DesktopPerformanceProfile,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_set_profile",
            json!({ "request": { "sessionId": session_id, "profile": profile } }),
        )
    }

    pub async fn set_target_fps(
        &self,
        locale: ApiLocale,
        session_id: &str,
        target_fps: u16,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_set_target_fps",
            json!({ "request": { "sessionId": session_id, "targetFps": target_fps } }),
        )
    }

    pub async fn configure_bandwidth(
        &self,
        locale: ApiLocale,
        session_id: &str,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_configure_bandwidth",
            json!({ "request": { "sessionId": session_id, "bandwidthMode": bandwidth_mode, "bandwidthLimitKib": bandwidth_limit_kib } }),
        )
    }

    pub async fn report_viewer_stats(
        &self,
        locale: ApiLocale,
        session_id: &str,
        queue_depth: u32,
        dropped_frames: u64,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_report_viewer_stats",
            json!({ "request": { "sessionId": session_id, "queuedRecords": queue_depth, "droppedRecords": dropped_frames } }),
        )
    }

    pub async fn snapshot(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<DesktopSessionSnapshot>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_snapshot",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn reconnect_now(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_reconnect_now",
            json!({ "request": { "sessionId": session_id } }),
        )
    }

    pub async fn route_probe(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<DesktopRouteProbeResult>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_route_probe",
            json!({ "request": { "sessionId": session_id } }),
        )
    }

    pub async fn transfer_file(
        &self,
        locale: ApiLocale,
        request: DesktopTransferFileRequest,
    ) -> Result<ApiResponse<DesktopTransferFileResult>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_transfer_file",
            json!({ "request": request }),
        )
    }

    pub async fn approve_vnc_certificate(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_approve_vnc_certificate",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn list_vnc_certificates(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<Vec<VncTrustApprovalRecord>>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_list_vnc_certificates",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn revoke_vnc_certificate(
        &self,
        locale: ApiLocale,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_revoke_vnc_certificate",
            json!({ "request": { "sessionId": session_id, "fingerprintSha256": fingerprint_sha256 } }),
        )
    }

    pub async fn import_vnc_custom_ca(
        &self,
        locale: ApiLocale,
        session_id: &str,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_import_vnc_custom_ca",
            json!({
                "request": {
                    "sessionId": session_id,
                    "displayName": display_name,
                    "certificateBase64": base64::engine::general_purpose::STANDARD.encode(certificate_bytes),
                }
            }),
        )
    }

    pub async fn list_vnc_custom_cas(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_list_vnc_custom_cas",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn revoke_vnc_custom_ca(
        &self,
        locale: ApiLocale,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "desktop_sessions_revoke_vnc_custom_ca",
            json!({ "request": { "sessionId": session_id, "fingerprintSha256": fingerprint_sha256 } }),
        )
    }
}
