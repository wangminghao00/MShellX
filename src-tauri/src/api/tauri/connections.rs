use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{
    ConnectionExportPayloadDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto,
    CreateFolderRequest, CreateProfileRequest, ImportConnectionsRequest, RecentConnectionDto,
    UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

#[tauri::command]
pub async fn connections_list(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<ConnectionNodeDto>> {
    context.connections().list()
}

#[tauri::command]
pub async fn connections_get(
    id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionNodeDto> {
    context
        .connections()
        .get(&normalize_required_string(id, "id")?)
}

#[tauri::command]
pub async fn connections_list_profiles(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<ConnectionProfileDto>> {
    context.connections().list_profiles()
}

#[tauri::command]
pub async fn connections_get_profile(
    id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionProfileDto> {
    context
        .connections()
        .get_profile(&normalize_required_string(id, "id")?)
}

#[tauri::command]
pub async fn connections_tree(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<WorkspaceConnectionTreeNode>> {
    context.connections().tree()
}

#[tauri::command]
pub async fn connections_list_recent(
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<RecentConnectionDto>> {
    context.connections().recent(8)
}

#[tauri::command]
pub async fn connections_record_history(
    connection_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<RecentConnectionDto> {
    context
        .connections()
        .record_history(&normalize_required_string(connection_id, "connection_id")?)
}

#[tauri::command]
pub async fn connections_delete_history(
    connection_id: String,
    context: tauri::State<'_, AppContext>,
) -> Result<()> {
    context
        .connections()
        .delete_history_item(&normalize_required_string(connection_id, "connection_id")?)
}

#[tauri::command]
pub async fn connections_clear_history(context: tauri::State<'_, AppContext>) -> Result<()> {
    context.connections().clear_history()
}

#[tauri::command]
pub async fn connections_export(
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionExportPayloadDto> {
    context.connections().export()
}

#[tauri::command]
pub async fn connections_create_folder(
    request: CreateFolderRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionFolderNodeDto> {
    context.connections().create_folder(request)
}

#[tauri::command]
pub async fn connections_update_folder(
    id: String,
    request: UpdateFolderRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionFolderNodeDto> {
    context
        .connections()
        .update_folder(&normalize_required_string(id, "id")?, request)
}

#[tauri::command]
pub async fn connections_create_profile(
    request: CreateProfileRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionProfileDto> {
    context.connections().create_profile(request)
}

#[tauri::command]
pub async fn connections_update_profile(
    id: String,
    request: UpdateProfileRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<ConnectionProfileDto> {
    context
        .connections()
        .update_profile(&normalize_required_string(id, "id")?, request)
}

#[tauri::command]
pub async fn connections_delete(id: String, context: tauri::State<'_, AppContext>) -> Result<()> {
    context
        .connections()
        .delete(&normalize_required_string(id, "id")?)
}

#[tauri::command]
pub async fn connections_import(
    request: ImportConnectionsRequest,
    context: tauri::State<'_, AppContext>,
) -> Result<Vec<ConnectionNodeDto>> {
    context.connections().import(request)
}
