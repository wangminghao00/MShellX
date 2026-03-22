use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::types::{MonitorSummarySnapshot, ProcessDetailPage, SystemInfoSnapshot};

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

    pub async fn get_remote_summary(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<MonitorSummarySnapshot>> {
        invoke(
            &self.client,
            locale,
            "monitoring_get_remote_summary",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn get_remote_system_info(
        &self,
        locale: ApiLocale,
        session_id: &str,
    ) -> Result<ApiResponse<SystemInfoSnapshot>> {
        invoke(
            &self.client,
            locale,
            "monitoring_get_remote_system_info",
            json!({ "sessionId": session_id }),
        )
    }

    pub async fn get_remote_process_detail(
        &self,
        locale: ApiLocale,
        session_id: &str,
        query: Option<&str>,
        sort_key: Option<&str>,
        sort_direction: Option<&str>,
        status_filter: Option<&str>,
        page: Option<u32>,
        page_size: Option<u32>,
    ) -> Result<ApiResponse<ProcessDetailPage>> {
        invoke(
            &self.client,
            locale,
            "monitoring_get_remote_process_detail",
            json!({
                "sessionId": session_id,
                "query": query,
                "sortKey": sort_key,
                "sortDirection": sort_direction,
                "statusFilter": status_filter,
                "page": page,
                "pageSize": page_size,
            }),
        )
    }
}
