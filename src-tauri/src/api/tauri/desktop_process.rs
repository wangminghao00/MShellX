use std::process::Stdio;

use base64::Engine as _;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::ok_local;
use crate::bootstrap::AppContext;
use crate::db;
use crate::db::path::DB_PATH_ENV;
use crate::errors::{AppError, Result};
use crate::host::configure_background_command;
use crate::types::{
    DesktopProcessLaunchContextDto, DesktopProcessSpawnRequest, DesktopProcessSpawnResultDto,
    DESKTOP_LAUNCH_CONTEXT_ENV,
};

#[tauri::command]
pub async fn desktop_process_spawn(
    request: DesktopProcessSpawnRequest,
    locale: Option<String>,
) -> Result<ApiResponse<DesktopProcessSpawnResultDto>> {
    ok_local(locale, spawn_desktop_process(request))
}

#[tauri::command]
pub async fn desktop_process_get_launch_context(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<DesktopProcessLaunchContextDto>>> {
    ok_local(locale, Ok(context.take_desktop_launch_context()))
}

fn spawn_desktop_process(
    request: DesktopProcessSpawnRequest,
) -> Result<DesktopProcessSpawnResultDto> {
    let launch_context = serde_json::to_vec(&request.launch_context).map_err(|error| {
        AppError::Serialization(format!("desktop launch context encode failed: {error}"))
    })?;
    let encoded_context =
        base64::engine::general_purpose::STANDARD.encode(launch_context.as_slice());

    let exe = std::env::current_exe()
        .map_err(|error| AppError::Other(format!("Resolve current executable failed: {error}")))?;

    let mut command = std::process::Command::new(&exe);
    configure_background_command(&mut command);
    command.stdin(Stdio::null());
    if cfg!(debug_assertions) {
        command.stdout(Stdio::inherit());
        command.stderr(Stdio::inherit());
    } else {
        command.stdout(Stdio::null());
        command.stderr(Stdio::null());
    }
    command.env(DESKTOP_LAUNCH_CONTEXT_ENV, encoded_context);
    command.env("MSHELLX_DATA_DIR", crate::host::resolve_app_data_dir());
    if let Ok(db) = db::instance() {
        command.env(DB_PATH_ENV, db.path());
    }

    let child = command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn desktop process failed: {error}")))?;

    log::info!(
        "[desktop-process-spawn] exe={} pid={} context={:?}",
        exe.display(),
        child.id(),
        request.launch_context
    );

    Ok(DesktopProcessSpawnResultDto {
        pid: Some(child.id()),
    })
}
