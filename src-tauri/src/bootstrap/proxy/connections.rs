use std::sync::Arc;

use serde_json::json;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::daemon::DaemonClient;
use crate::errors::Result;
use crate::types::{
    ConnectionExportPayloadDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto,
    CreateFolderRequest, CreateProfileRequest, ImportConnectionsRequest, RecentConnectionDto,
    UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

use super::common::invoke;

#[derive(Debug, Clone)]
pub struct ConnectionsProxyService {
    client: Arc<DaemonClient>,
}

impl ConnectionsProxyService {
    pub fn new(client: Arc<DaemonClient>) -> Self {
        Self { client }
    }

    pub fn list(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
        invoke(&self.client, locale, "connections_list", json!({}))
    }

    pub fn get(&self, locale: ApiLocale, id: &str) -> Result<ApiResponse<ConnectionNodeDto>> {
        invoke(&self.client, locale, "connections_get", json!({ "id": id }))
    }

    pub fn list_profiles(
        &self,
        locale: ApiLocale,
    ) -> Result<ApiResponse<Vec<ConnectionProfileDto>>> {
        invoke(&self.client, locale, "connections_list_profiles", json!({}))
    }

    pub fn get_profile(
        &self,
        locale: ApiLocale,
        id: &str,
    ) -> Result<ApiResponse<ConnectionProfileDto>> {
        invoke(
            &self.client,
            locale,
            "connections_get_profile",
            json!({ "id": id }),
        )
    }

    pub fn tree(&self, locale: ApiLocale) -> Result<ApiResponse<Vec<WorkspaceConnectionTreeNode>>> {
        invoke(&self.client, locale, "connections_tree", json!({}))
    }

    pub fn recent(
        &self,
        locale: ApiLocale,
        _limit: usize,
    ) -> Result<ApiResponse<Vec<RecentConnectionDto>>> {
        invoke(&self.client, locale, "connections_list_recent", json!({}))
    }

    pub fn record_history(
        &self,
        locale: ApiLocale,
        connection_id: &str,
    ) -> Result<ApiResponse<RecentConnectionDto>> {
        invoke(
            &self.client,
            locale,
            "connections_record_history",
            json!({ "connectionId": connection_id }),
        )
    }

    pub fn delete_history_item(
        &self,
        locale: ApiLocale,
        connection_id: &str,
    ) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "connections_delete_history",
            json!({ "connectionId": connection_id }),
        )
    }

    pub fn clear_history(&self, locale: ApiLocale) -> Result<ApiResponse<()>> {
        invoke(&self.client, locale, "connections_clear_history", json!({}))
    }

    pub fn export(&self, locale: ApiLocale) -> Result<ApiResponse<ConnectionExportPayloadDto>> {
        invoke(&self.client, locale, "connections_export", json!({}))
    }

    pub fn create_folder(
        &self,
        locale: ApiLocale,
        request: CreateFolderRequest,
    ) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
        invoke(
            &self.client,
            locale,
            "connections_create_folder",
            json!({ "request": request }),
        )
    }

    pub fn update_folder(
        &self,
        locale: ApiLocale,
        id: &str,
        request: UpdateFolderRequest,
    ) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
        invoke(
            &self.client,
            locale,
            "connections_update_folder",
            json!({ "id": id, "request": request }),
        )
    }

    pub fn create_profile(
        &self,
        locale: ApiLocale,
        request: CreateProfileRequest,
    ) -> Result<ApiResponse<ConnectionProfileDto>> {
        invoke(
            &self.client,
            locale,
            "connections_create_profile",
            json!({ "request": request }),
        )
    }

    pub fn update_profile(
        &self,
        locale: ApiLocale,
        id: &str,
        request: UpdateProfileRequest,
    ) -> Result<ApiResponse<ConnectionProfileDto>> {
        invoke(
            &self.client,
            locale,
            "connections_update_profile",
            json!({ "id": id, "request": request }),
        )
    }

    pub fn delete(&self, locale: ApiLocale, id: &str) -> Result<ApiResponse<()>> {
        invoke(
            &self.client,
            locale,
            "connections_delete",
            json!({ "id": id }),
        )
    }

    pub fn import(
        &self,
        locale: ApiLocale,
        request: ImportConnectionsRequest,
    ) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
        invoke(
            &self.client,
            locale,
            "connections_import",
            json!({ "request": request }),
        )
    }
}
