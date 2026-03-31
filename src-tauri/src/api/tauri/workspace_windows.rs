use std::process::Stdio;

use base64::Engine as _;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_local, ok_proxy, resolve_api_locale};
use crate::bootstrap::AppContext;
use crate::db;
use crate::db::path::DB_PATH_ENV;
use crate::errors::{AppError, Result};
use crate::host::configure_background_command;
use crate::types::{
    WorkspaceWindowIntentAbortRequest, WorkspaceWindowIntentCreateRequest,
    WorkspaceWindowIntentCreateResultDto, WorkspaceWindowIntentLookupRequest,
    WorkspaceWindowIntentRecordDto, WorkspaceWindowLaunchContextDto,
    WorkspaceWindowSpawnProcessRequest, WorkspaceWindowSpawnProcessResultDto,
    WORKSPACE_LAUNCH_CONTEXT_ENV,
};

#[tauri::command]
pub async fn workspace_windows_create_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentCreateRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentCreateResultDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    let source_window_id = context.window_leases().window_id_for_label(window.label());
    ok_proxy(
        locale,
        context
            .workspace_windows()
            .create_intent(api_locale, &source_window_id, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_claim_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    let target_window_id = context.window_leases().window_id_for_label(window.label());
    ok_proxy(
        locale,
        context
            .workspace_windows()
            .claim_intent(api_locale, &target_window_id, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_commit_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    let target_window_id = context.window_leases().window_id_for_label(window.label());
    ok_proxy(
        locale,
        context
            .workspace_windows()
            .commit_intent(api_locale, &target_window_id, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_abort_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentAbortRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    let actor_window_id = context.window_leases().window_id_for_label(window.label());
    ok_proxy(
        locale,
        context
            .workspace_windows()
            .abort_intent(api_locale, &actor_window_id, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_get_intent(
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let api_locale = resolve_api_locale(locale.clone());
    ok_proxy(
        locale,
        context.workspace_windows().get_intent(api_locale, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_spawn_process(
    request: WorkspaceWindowSpawnProcessRequest,
    locale: Option<String>,
) -> Result<ApiResponse<WorkspaceWindowSpawnProcessResultDto>> {
    ok_local(locale, spawn_workspace_shell_process(request))
}

#[tauri::command]
pub async fn workspace_windows_get_launch_context(
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<WorkspaceWindowLaunchContextDto>>> {
    ok_local(locale, Ok(context.take_launch_context()))
}

fn spawn_workspace_shell_process(
    request: WorkspaceWindowSpawnProcessRequest,
) -> Result<WorkspaceWindowSpawnProcessResultDto> {
    let launch_context = serde_json::to_vec(&request.launch_context).map_err(|error| {
        AppError::Serialization(format!("workspace launch context encode failed: {error}"))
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
    command.env(WORKSPACE_LAUNCH_CONTEXT_ENV, encoded_context);
    // Inherit data directory so the child window finds the same daemon manifest.
    let data_dir = crate::host::resolve_app_data_dir();
    command.env("MSHELLX_DATA_DIR", data_dir);
    if let Ok(db) = db::instance() {
        command.env(DB_PATH_ENV, db.path());
    }

    let child = command.spawn().map_err(|error| {
        AppError::Other(format!("Spawn workspace shell process failed: {error}"))
    })?;

    log::info!(
        "[workspace-spawn] exe={} pid={} context={:?}",
        exe.display(),
        child.id(),
        request.launch_context
    );

    Ok(WorkspaceWindowSpawnProcessResultDto {
        pid: Some(child.id()),
    })
}
