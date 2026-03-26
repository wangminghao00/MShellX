use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::application::OpenSessionRequest;
use crate::core::runtime_session::RuntimeSessionDescriptor;
use crate::daemon::DaemonClient;
use crate::errors::Result;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct RuntimeSessionsProxyService {
    client: Arc<DaemonClient>,
}

impl RuntimeSessionsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn open_connection(
        &self,
        locale: ApiLocale,
        connection_id: &str,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "runtime_sessions_open_connection",
            json!({
                "connectionId": connection_id,
            }),
        )
    }

    pub async fn open_session(
        &self,
        locale: ApiLocale,
        request: OpenSessionRequest,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "runtime_sessions_open",
            json!({ "request": request }),
        )
    }

    pub async fn close(&self, locale: ApiLocale, session_id: &str) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "runtime_sessions_close",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn reconnect(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "runtime_sessions_reconnect",
            json!({ "sessionId": session_id }),
        )
    }

    pub fn get(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<RuntimeSessionDescriptor>> {
        invoke(
            &self.client,
            locale,
            "runtime_sessions_get",
            json!({ "sessionId": session_id }),
        )
    }

    pub fn list(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<RuntimeSessionDescriptor>>> {
        invoke(&self.client, locale, "runtime_sessions_list", json!({}))
    }
}
