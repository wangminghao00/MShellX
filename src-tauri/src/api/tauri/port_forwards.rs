use serde::Deserialize;

use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::PortForwardRequest;
use crate::errors::Result;
use crate::services::ssh::PortForwardInfo;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardStartRequest {
    pub session_id: String,
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardStopRequest {
    pub session_id: String,
    pub forward_id: String,
}

#[tauri::command]
pub async fn port_forwards_start_local(
    request: PortForwardStartRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<PortForwardInfo> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .port_forwards()
        .start_local(
            &session_id,
            PortForwardRequest {
                local_host: request.local_host,
                local_port: request.local_port,
                remote_host: request.remote_host,
                remote_port: request.remote_port,
            },
        )
        .await
}

#[tauri::command]
pub async fn port_forwards_start_remote(
    request: PortForwardStartRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<PortForwardInfo> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    context
        .port_forwards()
        .start_remote(
            &session_id,
            PortForwardRequest {
                local_host: request.local_host,
                local_port: request.local_port,
                remote_host: request.remote_host,
                remote_port: request.remote_port,
            },
        )
        .await
}

#[tauri::command]
pub async fn port_forwards_stop(
    request: PortForwardStopRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    let session_id = normalize_required_string(request.session_id, "session_id")?;
    let forward_id = normalize_required_string(request.forward_id, "forward_id")?;
    context.port_forwards().stop(&session_id, &forward_id).await
}

#[tauri::command]
pub async fn port_forwards_list(
    session_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<PortForwardInfo>> {
    context
        .port_forwards()
        .list(&normalize_required_string(session_id, "session_id")?)
        .await
}
