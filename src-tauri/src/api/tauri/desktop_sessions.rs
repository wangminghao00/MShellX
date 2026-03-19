use base64::Engine as _;

use crate::api::tauri::support::{
    ensure_non_blank, normalize_required_string, normalize_target_fps, require_positive_dimension,
};
use crate::application::DesktopConnectRequest;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopSessionSnapshot, DesktopViewerControlEventV2};
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustApprovalRecord};
use crate::types::{
    DesktopBandwidthModeRequest, DesktopClipboardRequest, DesktopDisplayPauseRequest,
    DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest, DesktopProfileRequest,
    DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest, DesktopRouteProbeRequest,
    DesktopRouteProbeResult, DesktopTargetFpsRequest, DesktopTransferFileRequest,
    DesktopTransferFileResult, DesktopViewerAttachRequest, DesktopViewerDetachRequest,
    DesktopViewerStatsRequest, DesktopVncCertificateRequest, DesktopVncCustomCaImportRequest,
};

#[tauri::command]
pub async fn desktop_sessions_open(
    request: DesktopConnectRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context.desktop_sessions().open(request).await
}

#[tauri::command]
pub async fn desktop_sessions_attach_viewer<R: tauri::Runtime>(
    webview: tauri::Webview<R>,
    request: DesktopViewerAttachRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let control_channel = request
        .control_channel
        .channel_on::<R, DesktopViewerControlEventV2>(webview.clone());
    let frame_channel = request
        .frame_channel
        .channel_on::<R, tauri::ipc::Response>(webview);
    context
        .desktop_sessions()
        .attach_viewer(&session_id, control_channel, frame_channel)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_detach_viewer(
    request: DesktopViewerDetachRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context.desktop_sessions().detach_viewer(&session_id).await
}

#[tauri::command]
pub async fn desktop_sessions_send_pointer(
    request: DesktopPointerRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .send_pointer(&session_id, request.x, request.y, request.buttons)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_send_key(
    request: DesktopKeyRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let key = normalize_required_string(request.key, "key")?;
    context
        .desktop_sessions()
        .send_key(&session_id, &key, request.down)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_set_clipboard(
    request: DesktopClipboardRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .set_clipboard(&session_id, request.text)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_resize(
    request: DesktopResizeRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let width = require_positive_dimension(request.width, "width")?;
    let height = require_positive_dimension(request.height, "height")?;
    context
        .desktop_sessions()
        .resize(&session_id, width, height)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_refresh(
    request: DesktopRefreshRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .refresh(&session_id, request.full.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn desktop_sessions_set_fullscreen(
    request: DesktopFullscreenRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .set_fullscreen(&session_id, request.fullscreen)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_set_display_paused(
    request: DesktopDisplayPauseRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .set_display_paused(&session_id, request.paused)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_set_profile(
    request: DesktopProfileRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .set_profile(&session_id, request.profile)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_set_target_fps(
    request: DesktopTargetFpsRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .set_target_fps(&session_id, normalize_target_fps(request.target_fps))
        .await
}

#[tauri::command]
pub async fn desktop_sessions_configure_bandwidth(
    request: DesktopBandwidthModeRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .configure_bandwidth(
            &session_id,
            request.bandwidth_mode,
            request.bandwidth_limit_kib.unwrap_or(0),
        )
        .await
}

#[tauri::command]
pub async fn desktop_sessions_report_viewer_stats(
    request: DesktopViewerStatsRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .desktop_sessions()
        .report_viewer_stats(&session_id, request.queued_records, request.dropped_records)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_snapshot(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<DesktopSessionSnapshot> {
    context
        .desktop_sessions()
        .snapshot(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_approve_vnc_certificate(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context
        .desktop_sessions()
        .approve_vnc_certificate(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_certificates(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<VncTrustApprovalRecord>> {
    context
        .desktop_sessions()
        .list_vnc_certificates(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_certificate(
    request: DesktopVncCertificateRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let fingerprint = normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;
    context
        .desktop_sessions()
        .revoke_vnc_certificate(&session_id, &fingerprint)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_import_vnc_custom_ca(
    request: DesktopVncCustomCaImportRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<VncCustomCaCertificateRecord>> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    ensure_non_blank(&request.certificate_base64, "certificate_base64")?;
    let certificate_bytes = base64::engine::general_purpose::STANDARD
        .decode(request.certificate_base64.trim())
        .map_err(|error| {
            AppError::Other(format!("Decode VNC custom CA payload failed: {error}"))
        })?;
    context
        .desktop_sessions()
        .import_vnc_custom_ca(&session_id, &request.display_name, &certificate_bytes)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_custom_cas(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<VncCustomCaCertificateRecord>> {
    context
        .desktop_sessions()
        .list_vnc_custom_cas(&normalize_required_string(session_id, "session_id")?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_custom_ca(
    request: DesktopVncCertificateRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let fingerprint = normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;
    context
        .desktop_sessions()
        .revoke_vnc_custom_ca(&session_id, &fingerprint)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_reconnect_now(
    request: DesktopReconnectRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<RuntimeSessionDescriptor> {
    context
        .desktop_sessions()
        .reconnect_now(&normalize_required_string(
            request.session_id,
            "session_id",
        )?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_route_probe(
    request: DesktopRouteProbeRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<DesktopRouteProbeResult> {
    context
        .desktop_sessions()
        .route_probe(&normalize_required_string(
            request.session_id,
            "session_id",
        )?)
        .await
}

#[tauri::command]
pub async fn desktop_sessions_transfer_file(
    request: DesktopTransferFileRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<DesktopTransferFileResult> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    ensure_non_blank(&request.local_path, "local_path")?;
    ensure_non_blank(&request.remote_path, "remote_path")?;
    let side_channel_session_id = request
        .side_channel_session_id
        .map(|value| normalize_required_string(value, "side_channel_session_id"))
        .transpose()?;
    context
        .desktop_sessions()
        .transfer_file(DesktopTransferFileRequest {
            session_id,
            side_channel_session_id,
            direction: request.direction,
            local_path: request.local_path.trim().to_string(),
            remote_path: request.remote_path.trim().to_string(),
        })
        .await
}
