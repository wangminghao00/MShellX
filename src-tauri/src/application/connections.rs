use crate::errors::Result;
use crate::services::connections::ConnectionService;
use crate::types::{
    ConnectionConfigNodeDto, ConnectionExportPayloadDto, ConnectionFolderNodeDto,
    ConnectionNodeDto, ConnectionProfileDto, CreateConfigRequest, CreateFolderRequest,
    CreateProfileRequest, ImportConnectionsRequest, RecentConnectionDto,
    UpdateConfigRequest, UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

#[derive(Debug, Clone)]
pub struct ConnectionsApplicationService {
    inner: ConnectionService,
}

impl ConnectionsApplicationService {
    #[must_use]
    pub fn new(inner: ConnectionService) -> Self {
        Self { inner }
    }

    #[must_use]
    pub fn inner(&self) -> &ConnectionService {
        &self.inner
    }

    pub fn list(&self) -> Result<Vec<ConnectionNodeDto>> {
        self.inner.list()
    }

    pub fn get(&self, id: &str) -> Result<ConnectionNodeDto> {
        self.inner.get(id)
    }

    pub fn list_profiles(&self) -> Result<Vec<ConnectionProfileDto>> {
        self.inner.list_profiles()
    }

    pub fn get_profile(&self, id: &str) -> Result<ConnectionProfileDto> {
        self.inner.get_profile(id)
    }

    pub fn tree(&self) -> Result<Vec<WorkspaceConnectionTreeNode>> {
        self.inner.tree()
    }

    pub fn recent(&self, limit: usize) -> Result<Vec<RecentConnectionDto>> {
        self.inner.recent(limit)
    }

    pub fn record_history(&self, connection_id: &str) -> Result<RecentConnectionDto> {
        self.inner.record_history(connection_id)
    }

    pub fn delete_history_item(&self, connection_id: &str) -> Result<()> {
        self.inner.delete_history_item(connection_id)
    }

    pub fn clear_history(&self) -> Result<()> {
        self.inner.clear_history()
    }

    pub fn export(&self) -> Result<ConnectionExportPayloadDto> {
        self.inner.export()
    }

    pub fn create_folder(&self, request: CreateFolderRequest) -> Result<ConnectionFolderNodeDto> {
        self.inner.create_folder(request)
    }

    pub fn update_folder(
        &self,
        id: &str,
        request: UpdateFolderRequest,
    ) -> Result<ConnectionFolderNodeDto> {
        self.inner.update_folder(id, request)
    }

    pub fn create_config(&self, request: CreateConfigRequest) -> Result<ConnectionConfigNodeDto> {
        self.inner.create_config(request)
    }

    pub fn update_config(
        &self,
        id: &str,
        request: UpdateConfigRequest,
    ) -> Result<ConnectionConfigNodeDto> {
        self.inner.update_config(id, request)
    }

    pub fn create_profile(&self, request: CreateProfileRequest) -> Result<ConnectionProfileDto> {
        self.inner.create_profile(request)
    }

    pub fn update_profile(
        &self,
        id: &str,
        request: UpdateProfileRequest,
    ) -> Result<ConnectionProfileDto> {
        self.inner.update_profile(id, request)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        self.inner.delete_node(id)
    }

    pub fn import(&self, request: ImportConnectionsRequest) -> Result<Vec<ConnectionNodeDto>> {
        self.inner.replace_all(request)
    }
}
