use serde::Deserialize;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::core::runtime_session::{PortForwardDirection, PortForwardRequest};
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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortForwardReplaceRequest {
    pub session_id: String,
    pub forward_id: String,
    pub direction: PortForwardDirection,
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
}

#[tauri::command]
pub async fn port_forwards_start_local(
    request: PortForwardStartRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<PortForwardInfo>> {
    ok_local(
        locale,
        context
            .port_forwards()
            .start_local(
                &request.session_id,
                PortForwardRequest {
                    local_host: request.local_host,
                    local_port: request.local_port,
                    remote_host: request.remote_host,
                    remote_port: request.remote_port,
                },
            )
            .await,
    )
}

#[tauri::command]
pub async fn port_forwards_start_remote(
    request: PortForwardStartRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<PortForwardInfo>> {
    ok_local(
        locale,
        context
            .port_forwards()
            .start_remote(
                &request.session_id,
                PortForwardRequest {
                    local_host: request.local_host,
                    local_port: request.local_port,
                    remote_host: request.remote_host,
                    remote_port: request.remote_port,
                },
            )
            .await,
    )
}

#[tauri::command]
pub async fn port_forwards_stop(
    request: PortForwardStopRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale,
        context
            .port_forwards()
            .stop(&request.session_id, &request.forward_id)
            .await,
    )
}

#[tauri::command]
pub async fn port_forwards_replace(
    request: PortForwardReplaceRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<PortForwardInfo>> {
    ok_local(
        locale,
        context
            .port_forwards()
            .replace(
                &request.session_id,
                &request.forward_id,
                request.direction,
                PortForwardRequest {
                    local_host: request.local_host,
                    local_port: request.local_port,
                    remote_host: request.remote_host,
                    remote_port: request.remote_port,
                },
            )
            .await,
    )
}

#[tauri::command]
pub async fn port_forwards_list(
    session_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<PortForwardInfo>>> {
    ok_local(locale, context.port_forwards().list(&session_id).await)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{PortForwardReplaceRequest, PortForwardStartRequest, PortForwardStopRequest};
    use crate::core::runtime_session::PortForwardDirection;

    #[test]
    fn contract_port_forward_start_request_deserializes_camel_case_fields() {
        let raw = json!({
            "sessionId": "session-1",
            "localHost": "127.0.0.1",
            "localPort": 9000,
            "remoteHost": "db.internal",
            "remotePort": 5432
        });

        let decoded: PortForwardStartRequest =
            serde_json::from_value(raw).expect("port forward start request should decode");

        assert_eq!(decoded.session_id, "session-1");
        assert_eq!(decoded.local_host, "127.0.0.1");
        assert_eq!(decoded.local_port, 9000);
        assert_eq!(decoded.remote_host, "db.internal");
        assert_eq!(decoded.remote_port, 5432);
    }

    #[test]
    fn contract_port_forward_stop_request_deserializes_camel_case_fields() {
        let raw = json!({
            "sessionId": "session-2",
            "forwardId": "forward-2"
        });

        let decoded: PortForwardStopRequest =
            serde_json::from_value(raw).expect("port forward stop request should decode");

        assert_eq!(decoded.session_id, "session-2");
        assert_eq!(decoded.forward_id, "forward-2");
    }

    #[test]
    fn contract_port_forward_replace_request_deserializes_camel_case_fields() {
        let raw = json!({
            "sessionId": "session-3",
            "forwardId": "forward-3",
            "direction": "remote",
            "localHost": "127.0.0.1",
            "localPort": 7000,
            "remoteHost": "0.0.0.0",
            "remotePort": 7001
        });

        let decoded: PortForwardReplaceRequest =
            serde_json::from_value(raw).expect("port forward replace request should decode");

        assert_eq!(decoded.session_id, "session-3");
        assert_eq!(decoded.forward_id, "forward-3");
        assert_eq!(decoded.direction, PortForwardDirection::Remote);
        assert_eq!(decoded.local_host, "127.0.0.1");
        assert_eq!(decoded.local_port, 7000);
        assert_eq!(decoded.remote_host, "0.0.0.0");
        assert_eq!(decoded.remote_port, 7001);
    }
}
