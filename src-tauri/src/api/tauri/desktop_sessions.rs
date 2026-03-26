use base64::Engine as _;
use tauri::Manager;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{
    normalize_target_fps, ok_empty, ok_local, resolve_api_locale,
};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::protocols::shared::desktop::DesktopSessionSnapshot;
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustedFingerprintRecord};
use crate::types::{
    DesktopBandwidthModeRequest, DesktopClipboardRequest, DesktopDisplayPauseRequest,
    DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest, DesktopProfileRequest,
    DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest, DesktopTargetFpsRequest,
    DesktopViewerStatsRequest, DesktopVncCustomCaImportRequest, DesktopVncFingerprintRequest,
    DesktopSessionDescriptorDto, DesktopSessionOpenConnectionRequest,
};

#[tauri::command]
pub async fn desktop_sessions_open_connection(
    window: tauri::WebviewWindow,
    request: DesktopSessionOpenConnectionRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopSessionDescriptorDto>> {
    let _api_locale = resolve_api_locale(locale.clone());
    ok_local(
        locale,
        context
            .desktop_sessions()
            .open_connection(&window.app_handle(), window.label(), request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_send_pointer(
    request: DesktopPointerRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .send_pointer(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_send_key(
    request: DesktopKeyRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .send_key(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_clipboard(
    request: DesktopClipboardRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .set_clipboard(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_resize(
    request: DesktopResizeRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .resize(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_refresh(
    request: DesktopRefreshRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .refresh(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_fullscreen(
    request: DesktopFullscreenRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .set_fullscreen(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_display_paused(
    request: DesktopDisplayPauseRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .set_display_paused(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_profile(
    request: DesktopProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context.desktop_sessions().set_profile(request).await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_set_target_fps(
    mut request: DesktopTargetFpsRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    request.target_fps = normalize_target_fps(request.target_fps);
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .set_target_fps(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_configure_bandwidth(
    request: DesktopBandwidthModeRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .configure_bandwidth(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_report_viewer_stats(
    request: DesktopViewerStatsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .report_viewer_stats(request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_snapshot(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopSessionSnapshot>> {
    ok_local(
        locale,
        context.desktop_sessions().snapshot(&session_id).await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_reconnect(
    request: DesktopReconnectRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopSessionDescriptorDto>> {
    ok_local(
        locale,
        context
            .desktop_sessions()
            .reconnect(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_close(
    session_id: String,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .close(&app_handle, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_trust_vnc_fingerprint(
    session_id: String,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .trust_vnc_fingerprint(&app_handle, &session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_fingerprints(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncTrustedFingerprintRecord>>> {
    ok_local(
        locale,
        context
            .desktop_sessions()
            .list_vnc_fingerprints(&session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_fingerprint(
    request: DesktopVncFingerprintRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .revoke_vnc_fingerprint(&app_handle, request)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_import_vnc_custom_ca(
    request: DesktopVncCustomCaImportRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(request.certificate_base64.as_bytes())
        .unwrap_or_default();
    ok_local(
        locale,
        context
            .desktop_sessions()
            .import_vnc_custom_ca(&app_handle, request, &bytes)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_list_vnc_custom_cas(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<VncCustomCaCertificateRecord>>> {
    ok_local(
        locale,
        context
            .desktop_sessions()
            .list_vnc_custom_cas(&session_id)
            .await,
    )
}

#[tauri::command]
pub async fn desktop_sessions_revoke_vnc_custom_ca(
    request: DesktopVncFingerprintRequest,
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        context
            .desktop_sessions()
            .revoke_vnc_custom_ca(&app_handle, request)
            .await,
    )
}
