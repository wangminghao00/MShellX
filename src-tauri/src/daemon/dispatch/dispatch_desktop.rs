use base64::Engine as _;
use serde_json::Value;

use crate::api::tauri::support::{
    ensure_non_blank, normalize_required_string, require_positive_dimension,
};
use crate::application::DesktopConnectRequest;
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::types::{
    DesktopBandwidthModeRequest, DesktopClipboardRequest, DesktopDisplayPauseRequest,
    DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest, DesktopProfileRequest,
    DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest, DesktopRouteProbeRequest,
    DesktopTargetFpsRequest, DesktopTransferFileRequest, DesktopViewerDetachRequest,
    DesktopViewerStatsRequest, DesktopVncCertificateRequest, DesktopVncCustomCaImportRequest,
};

use super::dispatch_common::{field, request, to_value};

pub(super) async fn handle_desktop(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "desktop_sessions_open" => Some({
            let request: DesktopConnectRequest = request(payload)?;
            to_value(context.desktop_sessions().open(request).await?)
        }),
        "desktop_sessions_detach_viewer" => Some({
            let request: DesktopViewerDetachRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .detach_viewer(&session_id)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_send_pointer" => Some({
            let request: DesktopPointerRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .send_pointer(&session_id, request.x, request.y, request.buttons)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_send_key" => Some({
            let request: DesktopKeyRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let key = normalize_required_string(request.key, "key")?;
            context
                .desktop_sessions()
                .send_key(&session_id, &key, request.down)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_set_clipboard" => Some({
            let request: DesktopClipboardRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .set_clipboard(&session_id, request.text)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_resize" => Some({
            let request: DesktopResizeRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let width = require_positive_dimension(request.width, "width")?;
            let height = require_positive_dimension(request.height, "height")?;
            context
                .desktop_sessions()
                .resize(&session_id, width, height)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_refresh" => Some({
            let request: DesktopRefreshRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .refresh(&session_id, request.full.unwrap_or(false))
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_set_fullscreen" => Some({
            let request: DesktopFullscreenRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .set_fullscreen(&session_id, request.fullscreen)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_set_display_paused" => Some({
            let request: DesktopDisplayPauseRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .set_display_paused(&session_id, request.paused)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_set_profile" => Some({
            let request: DesktopProfileRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .set_profile(&session_id, request.profile)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_set_target_fps" => Some({
            let request: DesktopTargetFpsRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .set_target_fps(&session_id, request.target_fps)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_configure_bandwidth" => Some({
            let request: DesktopBandwidthModeRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .configure_bandwidth(
                    &session_id,
                    request.bandwidth_mode,
                    request.bandwidth_limit_kib.unwrap_or(0),
                )
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_report_viewer_stats" => Some({
            let request: DesktopViewerStatsRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            context
                .desktop_sessions()
                .report_viewer_stats(&session_id, request.queued_records, request.dropped_records)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_snapshot" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.desktop_sessions().snapshot(&session_id).await?)
        }),
        "desktop_sessions_approve_vnc_certificate" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            context
                .desktop_sessions()
                .approve_vnc_certificate(&session_id)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_list_vnc_certificates" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(
                context
                    .desktop_sessions()
                    .list_vnc_certificates(&session_id)
                    .await?,
            )
        }),
        "desktop_sessions_revoke_vnc_certificate" => Some({
            let request: DesktopVncCertificateRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let fingerprint =
                normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;
            context
                .desktop_sessions()
                .revoke_vnc_certificate(&session_id, &fingerprint)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_import_vnc_custom_ca" => Some({
            let request: DesktopVncCustomCaImportRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            ensure_non_blank(&request.certificate_base64, "certificate_base64")?;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(request.certificate_base64.trim())
                .map_err(|error| {
                    AppError::Other(format!("Decode VNC custom CA payload failed: {error}"))
                })?;
            to_value(
                context
                    .desktop_sessions()
                    .import_vnc_custom_ca(&session_id, &request.display_name, &bytes)
                    .await?,
            )
        }),
        "desktop_sessions_list_vnc_custom_cas" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(
                context
                    .desktop_sessions()
                    .list_vnc_custom_cas(&session_id)
                    .await?,
            )
        }),
        "desktop_sessions_revoke_vnc_custom_ca" => Some({
            let request: DesktopVncCertificateRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let fingerprint =
                normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;
            context
                .desktop_sessions()
                .revoke_vnc_custom_ca(&session_id, &fingerprint)
                .await?;
            Ok(Value::Null)
        }),
        "desktop_sessions_reconnect_now" => Some({
            let request: DesktopReconnectRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            to_value(
                context
                    .desktop_sessions()
                    .reconnect_now(&session_id)
                    .await?,
            )
        }),
        "desktop_sessions_route_probe" => Some({
            let request: DesktopRouteProbeRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            to_value(context.desktop_sessions().route_probe(&session_id).await?)
        }),
        "desktop_sessions_transfer_file" => Some({
            let request: DesktopTransferFileRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            ensure_non_blank(&request.local_path, "local_path")?;
            ensure_non_blank(&request.remote_path, "remote_path")?;
            to_value(
                context
                    .desktop_sessions()
                    .transfer_file(DesktopTransferFileRequest {
                        session_id,
                        side_channel_session_id: request.side_channel_session_id,
                        direction: request.direction,
                        local_path: request.local_path,
                        remote_path: request.remote_path,
                    })
                    .await?,
            )
        }),
        _ => None,
    };

    Ok(result)
}
