use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::types::SystemInfoSnapshot;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct MonitoringProxyService {
    client: Arc<DaemonClient>,
}

impl MonitoringProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub async fn kill_process(
        &self,
        locale: ApiLocale,
        session_id: &str,
        pid: u32,
    ) -> Result<ApiResponse<bool>> {
        invoke(
            &self.client,
            locale,
            "monitoring_kill_process",
            json!({ "sessionId": session_id, "pid": pid }),
        )
    }

    pub fn get_local_system_info(
        &self,
        locale: ApiLocale,
    ) -> Result<ApiResponse<SystemInfoSnapshot>> {
        invoke(
            &self.client,
            locale,
            "monitoring_get_local_system_info",
            json!({}),
        )
    }
}
