use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::core::runtime_session::RemoteExecResult;
use crate::daemon::DaemonClient;
use crate::errors::Result;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct RemoteExecProxyService {
    client: Arc<DaemonClient>,
}

impl RemoteExecProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn run(
        &self,
        locale: ApiLocale,
        session_id: &str,
        command: &str,
    ) -> Result<ApiResponse<RemoteExecResult>> {
        invoke(
            &self.client,
            locale,
            "remote_exec_run",
            json!({ "sessionId": session_id, "command": command }),
        )
    }
}
