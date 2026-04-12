use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{
    ConnectionExportPayloadDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto,
    CreateFolderRequest, CreateProfileRequest, ImportConnectionsRequest,
    ProtocolCapabilityRegistryItemDto, RecentConnectionDto, SerialPortItemDto, UpdateFolderRequest,
    UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

#[tauri::command]
pub async fn connections_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
    ok_local(locale, context.connections().list())
}

#[tauri::command]
pub async fn connections_get(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionNodeDto>> {
    ok_local(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().get(&id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_list_profiles(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionProfileDto>>> {
    ok_local(locale, context.connections().list_profiles())
}

#[tauri::command]
pub async fn connections_get_profile(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    ok_local(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().get_profile(&id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_tree(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<WorkspaceConnectionTreeNode>>> {
    ok_local(locale, context.connections().tree())
}

#[tauri::command]
pub async fn connections_list_recent(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<RecentConnectionDto>>> {
    ok_local(locale, context.connections().recent(8))
}

#[tauri::command]
pub async fn connections_list_serial_ports(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SerialPortItemDto>>> {
    ok_local(locale, context.connections().list_serial_ports())
}

#[tauri::command]
pub async fn serial_list_ports(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<SerialPortItemDto>>> {
    connections_list_serial_ports(locale, context).await
}

#[tauri::command]
pub async fn connections_record_history(
    connection_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RecentConnectionDto>> {
    ok_local(
        locale.clone(),
        (|| {
            let connection_id = normalize_required_string(connection_id, "connection_id")?;
            context.connections().record_history(&connection_id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_delete_history(
    connection_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale.clone(),
        (|| {
            let connection_id = normalize_required_string(connection_id, "connection_id")?;
            context.connections().delete_history_item(&connection_id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_clear_history(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(locale, context.connections().clear_history())
}

#[tauri::command]
pub async fn connections_export(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionExportPayloadDto>> {
    ok_local(locale, context.connections().export())
}

#[tauri::command]
pub async fn connections_create_folder(
    request: CreateFolderRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
    ok_local(locale, context.connections().create_folder(request))
}

#[tauri::command]
pub async fn connections_update_folder(
    id: String,
    request: UpdateFolderRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
    ok_local(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().update_folder(&id, request)
        })(),
    )
}

#[tauri::command]
pub async fn connections_create_profile(
    request: CreateProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    ok_local(locale, context.connections().create_profile(request))
}

#[tauri::command]
pub async fn connections_update_profile(
    id: String,
    request: UpdateProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    ok_local(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().update_profile(&id, request)
        })(),
    )
}

#[tauri::command]
pub async fn connections_delete(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    ok_local(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().delete(&id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_import(
    request: ImportConnectionsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
    ok_local(locale, context.connections().import(request))
}

#[tauri::command]
pub async fn capabilities_get_registry(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ProtocolCapabilityRegistryItemDto>>> {
    ok_local(locale, Ok(context.connections().capabilities_registry()))
}
