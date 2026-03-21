use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::infrastructure::logging::LogEntry;

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct LoggingProxyService {
    client: Arc<DaemonClient>,
}

impl LoggingProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub fn list(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<LogEntry>>> {
        invoke(&self.client, locale, "logs_get", json!({}))
    }

    pub fn clear(&self, locale: ApiLocale) -> Result<ApiResponse<()>> {
        invoke(&self.client, locale, "logs_clear", json!({}))
    }

    pub fn set_enabled(&self, locale: ApiLocale, enabled: bool) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "logs_set_enabled",
            json!({ "enabled": enabled }),
        )
    }
}
