use crate::api::response::ApiResponse;
use crate::api::tauri::support::{normalize_required_string, ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{
    ConnectionExportPayloadDto, ConnectionFolderNodeDto, ConnectionNodeDto, ConnectionProfileDto,
    CreateFolderRequest, CreateProfileRequest, ImportConnectionsRequest, RecentConnectionDto,
    UpdateFolderRequest, UpdateProfileRequest, WorkspaceConnectionTreeNode,
};

#[tauri::command]
pub async fn connections_list(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().list(api_locale))
}

#[tauri::command]
pub async fn connections_get(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionNodeDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().get(api_locale, &id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_list_profiles(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionProfileDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().list_profiles(api_locale))
}

#[tauri::command]
pub async fn connections_get_profile(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().get_profile(api_locale, &id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_tree(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<WorkspaceConnectionTreeNode>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().tree(api_locale))
}

#[tauri::command]
pub async fn connections_list_recent(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<RecentConnectionDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().recent(api_locale, 8))
}

#[tauri::command]
pub async fn connections_record_history(
    connection_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<RecentConnectionDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let connection_id = normalize_required_string(connection_id, "connection_id")?;
            context
                .connections()
                .record_history(api_locale, &connection_id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_delete_history(
    connection_id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let connection_id = normalize_required_string(connection_id, "connection_id")?;
            context
                .connections()
                .delete_history_item(api_locale, &connection_id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_clear_history(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().clear_history(api_locale))
}

#[tauri::command]
pub async fn connections_export(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionExportPayloadDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().export(api_locale))
}

#[tauri::command]
pub async fn connections_create_folder(
    request: CreateFolderRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.connections().create_folder(api_locale, request),
    )
}

#[tauri::command]
pub async fn connections_update_folder(
    id: String,
    request: UpdateFolderRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionFolderNodeDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context
                .connections()
                .update_folder(api_locale, &id, request)
        })(),
    )
}

#[tauri::command]
pub async fn connections_create_profile(
    request: CreateProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.connections().create_profile(api_locale, request),
    )
}

#[tauri::command]
pub async fn connections_update_profile(
    id: String,
    request: UpdateProfileRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<ConnectionProfileDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context
                .connections()
                .update_profile(api_locale, &id, request)
        })(),
    )
}

#[tauri::command]
pub async fn connections_delete(
    id: String,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale.clone(),
        (|| {
            let id = normalize_required_string(id, "id")?;
            context.connections().delete(api_locale, &id)
        })(),
    )
}

#[tauri::command]
pub async fn connections_import(
    request: ImportConnectionsRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Vec<ConnectionNodeDto>>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(locale, context.connections().import(api_locale, request))
}
