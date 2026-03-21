use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::types::{
    WorkspaceWindowIntentAbortRequest, WorkspaceWindowIntentCreateRequest,
    WorkspaceWindowIntentCreateResultDto, WorkspaceWindowIntentLookupRequest,
    WorkspaceWindowIntentRecordDto,
};

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct WorkspaceWindowsProxyService {
    client: Arc<DaemonClient>,
}

impl WorkspaceWindowsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub fn create_intent(
        &self,
        locale: ApiLocale,
        source_window_id: &str,
        request: WorkspaceWindowIntentCreateRequest,
    ) -> Result<ApiResponse<WorkspaceWindowIntentCreateResultDto>> {
        invoke(
            &self.client,
            locale,
            "workspace_windows_create_intent",
            json!({ "sourceWindowId": source_window_id, "request": request }),
        )
    }

    pub fn claim_intent(
        &self,
        locale: ApiLocale,
        target_window_id: &str,
        request: WorkspaceWindowIntentLookupRequest,
    ) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
        invoke(
            &self.client,
            locale,
            "workspace_windows_claim_intent",
            json!({ "targetWindowId": target_window_id, "request": request }),
        )
    }

    pub fn commit_intent(
        &self,
        locale: ApiLocale,
        target_window_id: &str,
        request: WorkspaceWindowIntentLookupRequest,
    ) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
        invoke(
            &self.client,
            locale,
            "workspace_windows_commit_intent",
            json!({ "targetWindowId": target_window_id, "request": request }),
        )
    }

    pub fn abort_intent(
        &self,
        locale: ApiLocale,
        actor_window_id: &str,
        request: WorkspaceWindowIntentAbortRequest,
    ) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
        invoke(
            &self.client,
            locale,
            "workspace_windows_abort_intent",
            json!({ "actorWindowId": actor_window_id, "request": request }),
        )
    }

    pub fn get_intent(
        &self,
        locale: ApiLocale,
        request: WorkspaceWindowIntentLookupRequest,
    ) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
        invoke(
            &self.client,
            locale,
            "workspace_windows_get_intent",
            json!({ "request": request }),
        )
    }
}
