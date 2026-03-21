use serde_json::Value;

use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::types::{
    CreateFolderRequest, CreateProfileRequest, ImportConnectionsRequest, UpdateFolderRequest,
    UpdateProfileRequest,
};

use super::dispatch_common::{field, request, to_value, IdArgs};

pub(super) fn handle_connections(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "connections_list" => Some(to_value(context.connections().list()?)),
        "connections_get" => Some({
            let args: IdArgs = serde_json::from_value(payload.clone()).map_err(|error| {
                AppError::Other(format!("Decode connections_get args failed: {error}"))
            })?;
            let id = normalize_required_string(args.id, "id")?;
            to_value(context.connections().get(&id)?)
        }),
        "connections_list_profiles" => Some(to_value(context.connections().list_profiles()?)),
        "connections_get_profile" => Some({
            let args: IdArgs = serde_json::from_value(payload.clone()).map_err(|error| {
                AppError::Other(format!(
                    "Decode connections_get_profile args failed: {error}"
                ))
            })?;
            let id = normalize_required_string(args.id, "id")?;
            to_value(context.connections().get_profile(&id)?)
        }),
        "connections_tree" => Some(to_value(context.connections().tree()?)),
        "connections_list_recent" => Some(to_value(context.connections().recent(8)?)),
        "connections_record_history" => Some({
            let connection_id = normalize_required_string(
                field::<String>(payload, "connectionId")?,
                "connection_id",
            )?;
            to_value(context.connections().record_history(&connection_id)?)
        }),
        "connections_delete_history" => Some({
            let connection_id = normalize_required_string(
                field::<String>(payload, "connectionId")?,
                "connection_id",
            )?;
            context.connections().delete_history_item(&connection_id)?;
            Ok(Value::Null)
        }),
        "connections_clear_history" => Some({
            context.connections().clear_history()?;
            Ok(Value::Null)
        }),
        "connections_export" => Some(to_value(context.connections().export()?)),
        "connections_create_folder" => Some({
            let request: CreateFolderRequest = request(payload)?;
            to_value(context.connections().create_folder(request)?)
        }),
        "connections_update_folder" => Some({
            let id = normalize_required_string(field::<String>(payload, "id")?, "id")?;
            let request: UpdateFolderRequest = request(payload)?;
            to_value(context.connections().update_folder(&id, request)?)
        }),
        "connections_create_profile" => Some({
            let request: CreateProfileRequest = request(payload)?;
            to_value(context.connections().create_profile(request)?)
        }),
        "connections_update_profile" => Some({
            let id = normalize_required_string(field::<String>(payload, "id")?, "id")?;
            let request: UpdateProfileRequest = request(payload)?;
            to_value(context.connections().update_profile(&id, request)?)
        }),
        "connections_delete" => Some({
            let id = normalize_required_string(field::<String>(payload, "id")?, "id")?;
            context.connections().delete(&id)?;
            Ok(Value::Null)
        }),
        "connections_import" => Some({
            let request: ImportConnectionsRequest = request(payload)?;
            to_value(context.connections().import(request)?)
        }),
        "logs_get" => Some(to_value(context.logging().list())),
        "logs_clear" => Some({
            context.logging().clear();
            Ok(Value::Null)
        }),
        "logs_set_enabled" => Some({
            let enabled = field::<bool>(payload, "enabled")?;
            context.logging().set_enabled(enabled);
            Ok(Value::Null)
        }),
        _ => None,
    };

    Ok(result)
}
