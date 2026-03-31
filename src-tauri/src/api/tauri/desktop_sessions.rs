use base64::Engine as _;
use tauri::Manager;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_empty, ok_local, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::protocols::shared::desktop::DesktopSessionSnapshot;
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustedFingerprintRecord};
use crate::types::{
    DesktopReconnectRequest, DesktopSessionDescriptorDto, DesktopSessionOpenConnectionRequest,
    DesktopVncCustomCaImportRequest, DesktopVncFingerprintRequest,
};

#[tauri::command]
pub async fn desktop_open(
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
pub async fn desktop_snapshot(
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
pub async fn desktop_reconnect(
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
pub async fn desktop_close(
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
pub async fn desktop_trust_approve(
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
pub async fn desktop_trust_list(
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
pub async fn desktop_trust_revoke(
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
pub async fn desktop_ca_import(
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
pub async fn desktop_ca_list(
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
pub async fn desktop_ca_revoke(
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
