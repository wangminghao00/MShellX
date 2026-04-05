use serde::Deserialize;
use serde_json::Value;

use crate::api::tauri::port_forwards::{
    PortForwardReplaceRequest, PortForwardStartRequest, PortForwardStopRequest,
};
use crate::api::tauri::support::{ensure_non_blank, normalize_required_string};
use crate::bootstrap::DaemonContext;
use crate::core::runtime_session::PortForwardRequest;
use crate::errors::{AppError, Result};

use super::dispatch_common::{field, request, to_value};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteExecArgs {
    session_id: String,
    command: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionPathArgs {
    session_id: String,
    path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionFileWriteArgs {
    session_id: String,
    path: String,
    content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionDeleteArgs {
    session_id: String,
    path: String,
    is_dir: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionRenameArgs {
    session_id: String,
    old_path: String,
    new_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadArgs {
    session_id: String,
    local_path: String,
    remote_path: String,
    task_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadEntriesArgs {
    session_id: String,
    local_paths: Vec<String>,
    remote_target_dir: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadArgs {
    session_id: String,
    remote_path: String,
    local_path: String,
    task_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadEntriesArgs {
    session_id: String,
    remote_paths: Vec<String>,
    local_target_dir: String,
    task_id_prefix: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionTaskArgs {
    session_id: String,
    task_id: String,
}

pub(super) async fn handle_remote(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "remote_exec_run" => Some({
            let args: RemoteExecArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_exec_run args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.command, "command")?;
            to_value(
                context
                    .remote_exec()
                    .run(&session_id, &args.command)
                    .await?,
            )
        }),
        "remote_fs_list_dir" => Some({
            let args: SessionPathArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_list_dir args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            to_value(
                context
                    .remote_fs()
                    .list_dir(&session_id, &args.path)
                    .await?,
            )
        }),
        "remote_fs_stat" => Some({
            let args: SessionPathArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_stat args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            to_value(context.remote_fs().stat(&session_id, &args.path).await?)
        }),
        "remote_fs_create_dir" => Some({
            let args: SessionPathArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_create_dir args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            context
                .remote_fs()
                .create_dir(&session_id, &args.path)
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_create_file" => Some({
            let args: SessionPathArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_create_file args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            context
                .remote_fs()
                .create_file(&session_id, &args.path)
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_delete" => Some({
            let args: SessionDeleteArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_delete args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            context
                .remote_fs()
                .delete(&session_id, &args.path, args.is_dir)
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_rename" => Some({
            let args: SessionRenameArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_rename args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.old_path, "old_path")?;
            ensure_non_blank(&args.new_path, "new_path")?;
            context
                .remote_fs()
                .rename(&session_id, &args.old_path, &args.new_path)
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_read_file" => Some({
            let args: SessionPathArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_read_file args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            to_value(
                context
                    .remote_fs()
                    .read_file(&session_id, &args.path)
                    .await?,
            )
        }),
        "remote_fs_write_file" => Some({
            let args: SessionFileWriteArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode remote_fs_write_file args failed: {error}"))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.path, "path")?;
            context
                .remote_fs()
                .write_file(&session_id, &args.path, &args.content)
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_upload" => Some({
            let args: UploadArgs = serde_json::from_value(payload.clone()).map_err(|error| {
                AppError::Other(format!("Decode remote_fs_upload args failed: {error}"))
            })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.local_path, "local_path")?;
            ensure_non_blank(&args.remote_path, "remote_path")?;
            context
                .remote_fs()
                .upload(
                    &session_id,
                    &args.local_path,
                    &args.remote_path,
                    args.task_id.as_deref(),
                )
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_upload_entries" => Some({
            let args: UploadEntriesArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!(
                        "Decode remote_fs_upload_entries args failed: {error}"
                    ))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.remote_target_dir, "remote_target_dir")?;
            if !args.local_paths.is_empty() {
                context
                    .remote_fs()
                    .upload_entries(&session_id, &args.local_paths, &args.remote_target_dir)
                    .await?;
            }
            Ok(Value::Null)
        }),
        "remote_fs_download" => Some({
            let args: DownloadArgs = serde_json::from_value(payload.clone()).map_err(|error| {
                AppError::Other(format!("Decode remote_fs_download args failed: {error}"))
            })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.remote_path, "remote_path")?;
            ensure_non_blank(&args.local_path, "local_path")?;
            context
                .remote_fs()
                .download(
                    &session_id,
                    &args.remote_path,
                    &args.local_path,
                    args.task_id.as_deref(),
                )
                .await?;
            Ok(Value::Null)
        }),
        "remote_fs_download_entries" => Some({
            let args: DownloadEntriesArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!(
                        "Decode remote_fs_download_entries args failed: {error}"
                    ))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            ensure_non_blank(&args.local_target_dir, "local_target_dir")?;
            if !args.remote_paths.is_empty() {
                context
                    .remote_fs()
                    .download_entries(
                        &session_id,
                        &args.remote_paths,
                        &args.local_target_dir,
                        args.task_id_prefix.as_deref(),
                    )
                    .await?;
            }
            Ok(Value::Null)
        }),
        "remote_fs_cancel_transfer" => Some({
            let args: SessionTaskArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!(
                        "Decode remote_fs_cancel_transfer args failed: {error}"
                    ))
                })?;
            let session_id = normalize_required_string(args.session_id, "session_id")?;
            let task_id = normalize_required_string(args.task_id, "task_id")?;
            to_value(
                context
                    .remote_fs()
                    .cancel_transfer(&session_id, &task_id)
                    .await?,
            )
        }),
        "remote_fs_list_transfer_tasks" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.remote_fs().list_transfer_tasks(&session_id)?)
        }),
        "remote_fs_clear_finished_transfers" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.remote_fs().clear_finished_transfers(&session_id)?)
        }),
        "port_forwards_start_local" => Some({
            let request: PortForwardStartRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            to_value(
                context
                    .port_forwards()
                    .start_local(
                        &session_id,
                        PortForwardRequest {
                            local_host: request.local_host,
                            local_port: request.local_port,
                            remote_host: request.remote_host,
                            remote_port: request.remote_port,
                        },
                    )
                    .await?,
            )
        }),
        "port_forwards_start_remote" => Some({
            let request: PortForwardStartRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            to_value(
                context
                    .port_forwards()
                    .start_remote(
                        &session_id,
                        PortForwardRequest {
                            local_host: request.local_host,
                            local_port: request.local_port,
                            remote_host: request.remote_host,
                            remote_port: request.remote_port,
                        },
                    )
                    .await?,
            )
        }),
        "port_forwards_stop" => Some({
            let request: PortForwardStopRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let forward_id = normalize_required_string(request.forward_id, "forward_id")?;
            context
                .port_forwards()
                .stop(&session_id, &forward_id)
                .await?;
            Ok(Value::Null)
        }),
        "port_forwards_replace" => Some({
            let request: PortForwardReplaceRequest = request(payload)?;
            let session_id = normalize_required_string(request.session_id, "session_id")?;
            let forward_id = normalize_required_string(request.forward_id, "forward_id")?;
            to_value(
                context
                    .port_forwards()
                    .replace(
                        &session_id,
                        &forward_id,
                        request.direction,
                        PortForwardRequest {
                            local_host: request.local_host,
                            local_port: request.local_port,
                            remote_host: request.remote_host,
                            remote_port: request.remote_port,
                        },
                    )
                    .await?,
            )
        }),
        "port_forwards_list" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.port_forwards().list(&session_id).await?)
        }),
        "monitoring_kill_process" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            let pid = field::<u32>(payload, "pid")?;
            to_value(context.monitoring().kill_process(&session_id, pid).await?)
        }),
        "monitoring_get_local_system_info" => {
            Some(to_value(context.monitoring().get_local_system_info()?))
        }
        _ => None,
    };

    Ok(result)
}
