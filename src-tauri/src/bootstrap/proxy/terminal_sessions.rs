use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::application::TerminalConnectRequest;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::core::terminal::TerminalEventSnapshot;
use crate::daemon::DaemonClient;
use crate::errors::Result;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct TerminalSessionsProxyService {
    client: Arc<DaemonClient>,
}

impl TerminalSessionsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn open(
        &self,
        locale: ApiLocale,
        request: TerminalConnectRequest,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "terminal_sessions_open",
            json!({ "request": request }),
        )
    }

    pub async fn snapshot(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<TerminalEventSnapshot>> {
        invoke(
            &self.client,
            locale,
            "terminal_sessions_snapshot",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn write(
        &self,
        locale: ApiLocale,
        session_id: &str,
        data: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "terminal_sessions_write",
            json!({ "sessionId": session_id, "data": data }),
        )
    }

    pub async fn resize(
        &self,
        locale: ApiLocale,
        session_id: &str,
        rows: u16,
        cols: u16,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "terminal_sessions_resize",
            json!({ "sessionId": session_id, "rows": rows, "cols": cols }),
        )
    }
}
