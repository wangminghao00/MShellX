use base64::Engine as _;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{
    normalize_required_string, normalize_target_fps, ok_proxy, resolve_api_locale,
};
use crate::application::DesktopConnectRequest;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopControlChannel, DesktopFrameChannel, DesktopSessionSnapshot, DesktopViewerControlEventV2,
};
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
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.desktop_sessions().open(api_locale, request).await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_attach_viewer<R: tauri::Runtime>(
    webview: tauri::Webview<R>,
    request: DesktopViewerAttachRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    match normalize_required_string(request.session_id, "session_id") {
        Ok(session_id) => {
            let control_channel = DesktopControlChannel::from_tauri(
                request
                    .control_channel
                    .channel_on::<R, DesktopViewerControlEventV2>(webview.clone()),
            );
            let frame_channel = DesktopFrameChannel::from_tauri(
                request
                    .frame_channel
                    .channel_on::<R, tauri::ipc::Response>(webview),
            );
            ok_proxy(
                locale,
                context
                    .desktop_sessions()
                    .attach_viewer(api_locale, &session_id, control_channel, frame_channel)
                    .await,
            )
        }
        Err(error) => Ok(ApiResponse::error(
            error.code(),
            error.localized_message(api_locale),
        )),
    }
}

#[tauri::command]
pub async fn desktop_sessions_detach_viewer(
    request: DesktopViewerDetachRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .detach_viewer(api_locale, &request.session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_send_pointer(
    request: DesktopPointerRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .send_pointer(
                api_locale,
                &request.session_id,
                request.x,
                request.y,
                request.buttons,
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_send_key(
    request: DesktopKeyRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .send_key(api_locale, &request.session_id, &request.key, request.down)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_clipboard(
    request: DesktopClipboardRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .set_clipboard(api_locale, &request.session_id, request.text)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_resize(
    request: DesktopResizeRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .resize(
                api_locale,
                &request.session_id,
                request.width,
                request.height,
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_refresh(
    request: DesktopRefreshRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .refresh(
                api_locale,
                &request.session_id,
                request.full.unwrap_or(false),
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_fullscreen(
    request: DesktopFullscreenRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .set_fullscreen(api_locale, &request.session_id, request.fullscreen)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_display_paused(
    request: DesktopDisplayPauseRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .set_display_paused(api_locale, &request.session_id, request.paused)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_profile(
    request: DesktopProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .set_profile(api_locale, &request.session_id, request.profile)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_target_fps(
    request: DesktopTargetFpsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .set_target_fps(
                api_locale,
                &request.session_id,
                normalize_target_fps(request.target_fps),
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_configure_bandwidth(
    request: DesktopBandwidthModeRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .configure_bandwidth(
                api_locale,
                &request.session_id,
                request.bandwidth_mode,
                request.bandwidth_limit_kib.unwrap_or(0),
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_report_viewer_stats(
    request: DesktopViewerStatsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .report_viewer_stats(
                api_locale,
                &request.session_id,
                request.queued_records,
                request.dropped_records,
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_snapshot(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopSessionSnapshot>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .snapshot(api_locale, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_approve_vnc_certificate(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .approve_vnc_certificate(api_locale, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_certificates(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncTrustApprovalRecord>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .list_vnc_certificates(api_locale, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_certificate(
    request: DesktopVncCertificateRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .revoke_vnc_certificate(api_locale, &request.session_id, &request.fingerprint_sha256)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_import_vnc_custom_ca(
    request: DesktopVncCustomCaImportRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
    let api_locale = resolve_api_locale(locale.clone());
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(request.certificate_base64.as_bytes())
        .unwrap_or_default();
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .import_vnc_custom_ca(
                api_locale,
                &request.session_id,
                &request.display_name,
                &bytes,
            )
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_custom_cas(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .list_vnc_custom_cas(api_locale, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_custom_ca(
    request: DesktopVncCertificateRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .revoke_vnc_custom_ca(api_locale, &request.session_id, &request.fingerprint_sha256)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_reconnect_now(
    request: DesktopReconnectRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .reconnect_now(api_locale, &request.session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_route_probe(
    request: DesktopRouteProbeRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopRouteProbeResult>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .route_probe(api_locale, &request.session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_transfer_file(
    request: DesktopTransferFileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopTransferFileResult>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context
            .desktop_sessions()
            .transfer_file(api_locale, request)
            .await,
    )
}
