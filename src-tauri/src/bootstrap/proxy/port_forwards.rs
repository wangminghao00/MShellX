use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::core::runtime_session::{PortForwardDirection, PortForwardRequest};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::services::ssh::PortForwardInfo;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct PortForwardsProxyService {
    client: Arc<DaemonClient>,
}

impl PortForwardsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn start_local(
        &self,
        locale: ApiLocale,
        session_id: &str,
        request: PortForwardRequest,
    ) -> Result<ApiResponse<PortForwardInfo>> {
        invoke(
            &self.client,
            locale,
            "port_forwards_start_local",
            json!({
                "request": {
                    "sessionId": session_id,
                    "localHost": request.local_host,
                    "localPort": request.local_port,
                    "remoteHost": request.remote_host,
                    "remotePort": request.remote_port,
                }
            }),
        )
    }

    pub async fn start_remote(
        &self,
        locale: ApiLocale,
        session_id: &str,
        request: PortForwardRequest,
    ) -> Result<ApiResponse<PortForwardInfo>> {
        invoke(
            &self.client,
            locale,
            "port_forwards_start_remote",
            json!({
                "request": {
                    "sessionId": session_id,
                    "localHost": request.local_host,
                    "localPort": request.local_port,
                    "remoteHost": request.remote_host,
                    "remotePort": request.remote_port,
                }
            }),
        )
    }

    pub async fn stop(
        &self,
        locale: ApiLocale,
        session_id: &str,
        forward_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "port_forwards_stop",
            json!({ "request": { "sessionId": session_id, "forwardId": forward_id } }),
        )
    }

    pub async fn replace(
        &self,
        locale: ApiLocale,
        session_id: &str,
        forward_id: &str,
        direction: PortForwardDirection,
        request: PortForwardRequest,
    ) -> Result<ApiResponse<PortForwardInfo>> {
        invoke(
            &self.client,
            locale,
            "port_forwards_replace",
            json!({
                "request": {
                    "sessionId": session_id,
                    "forwardId": forward_id,
                    "direction": direction,
                    "localHost": request.local_host,
                    "localPort": request.local_port,
                    "remoteHost": request.remote_host,
                    "remotePort": request.remote_port,
                }
            }),
        )
    }

    pub async fn list(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<Vec<PortForwardInfo>>> {
        invoke(
            &self.client,
            locale,
            "port_forwards_list",
            json!({ "sessionId": session_id }),
        )
    }
}
