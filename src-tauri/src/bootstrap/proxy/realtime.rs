use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketRuntimeConfig;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct RealtimeProxyService {
    client: Arc<DaemonClient>,
}

impl RealtimeProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub fn get_config(
        &self,
        locale: ApiLocale,
        window_id: String,
    ) -> Result<ApiResponse<WebSocketRuntimeConfig>> {
        invoke(
            &self.client,
            locale,
            "realtime_get_config",
            json!({ "windowId": window_id }),
        )
    }
}
