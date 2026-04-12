use crate::api::response::ApiResponse;
use crate::api::tauri::support::{build_app_window_with_retry, ok_local, AppWindowBuildOptions};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{
    WorkspaceWindowIntentAbortRequest, WorkspaceWindowIntentCreateRequest,
    WorkspaceWindowIntentCreateResultDto, WorkspaceWindowIntentLookupRequest,
    WorkspaceWindowIntentRecordDto, WorkspaceWindowLaunchContextDto,
    WorkspaceWindowSpawnProcessRequest, WorkspaceWindowSpawnProcessResultDto,
};
use std::time::Duration;
use tauri::Manager;

#[tauri::command]
pub async fn workspace_windows_create_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentCreateRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentCreateResultDto>> {
    let source_window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(
        locale,
        context
            .workspace_windows()
            .create_intent(source_window_id, request),
    )
}

#[tauri::command]
pub async fn workspace_windows_claim_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let target_window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(
        locale,
        context
            .workspace_windows()
            .claim_intent(&request.intent_id, target_window_id),
    )
}

#[tauri::command]
pub async fn workspace_windows_commit_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let target_window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(
        locale,
        context
            .workspace_windows()
            .commit_intent(&request.intent_id, &target_window_id),
    )
}

#[tauri::command]
pub async fn workspace_windows_abort_intent(
    window: tauri::WebviewWindow,
    request: WorkspaceWindowIntentAbortRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    let _actor_window_id = context
        .window_registry()
        .window_id_for_label(window.label());
    ok_local(
        locale,
        context
            .workspace_windows()
            .abort_intent(&request.intent_id, request.reason),
    )
}

#[tauri::command]
pub async fn workspace_windows_get_intent(
    request: WorkspaceWindowIntentLookupRequest,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowIntentRecordDto>> {
    ok_local(
        locale,
        context.workspace_windows().get_intent(&request.intent_id),
    )
}

#[tauri::command]
pub async fn workspace_windows_spawn_process(
    request: WorkspaceWindowSpawnProcessRequest,
    app: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<WorkspaceWindowSpawnProcessResultDto>> {
    let result = spawn_workspace_window(request, &app, &context).await;
    ok_local(locale, result)
}

#[tauri::command]
pub async fn workspace_windows_get_launch_context(
    window: tauri::WebviewWindow,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<WorkspaceWindowLaunchContextDto>>> {
    ok_local(
        locale,
        Ok(context.take_launch_context_for_label(window.label())),
    )
}

async fn spawn_workspace_window(
    request: WorkspaceWindowSpawnProcessRequest,
    app: &tauri::AppHandle,
    context: &AppContext,
) -> Result<WorkspaceWindowSpawnProcessResultDto> {
    let window_label = format!("workspace-window-{}", crate::utils::generate_id());
    let window_title = workspace_window_title(&request.launch_context);
    let gate = context.window_build_gate();
    let _gate = gate.lock().await;
    context.prepare_window_ready_wait(&window_label);
    context.set_launch_context_for_label(window_label.clone(), request.launch_context);
    if let Err(error) = build_app_window_with_retry(
        app,
        window_label.as_str(),
        window_title,
        "Open workspace window",
        AppWindowBuildOptions {
            decorations: Some(false),
            inner_size: Some((1400.0, 800.0)),
            center: true,
        },
    ) {
        context.clear_window_state(&window_label);
        return Err(error);
    }
    if let Err(error) = context
        .wait_window_ready(&window_label, Duration::from_secs(10))
        .await
    {
        if let Some(window) = app.get_webview_window(window_label.as_str()) {
            let _ = window.close();
        }
        context.clear_window_state(&window_label);
        return Err(error);
    }
    context.clear_window_ready_wait(&window_label);
    Ok(WorkspaceWindowSpawnProcessResultDto { window_label })
}

fn workspace_window_title(context: &WorkspaceWindowLaunchContextDto) -> String {
    match context {
        WorkspaceWindowLaunchContextDto::TransferExistingTerminal { .. } => {
            "MShellX Workspace".to_string()
        }
        WorkspaceWindowLaunchContextDto::OpenConnectionInNewProcess { node_name, .. } => {
            if node_name.trim().is_empty() {
                "MShellX Workspace".to_string()
            } else {
                format!("MShellX - {}", node_name.trim())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::workspace_window_title;
    use crate::types::WorkspaceWindowLaunchContextDto;

    #[test]
    fn workspace_window_title_uses_default_for_transfer_context() {
        let context = WorkspaceWindowLaunchContextDto::TransferExistingTerminal {
            transfer_id: "transfer-1".to_string(),
        };

        assert_eq!(workspace_window_title(&context), "MShellX Workspace");
    }

    #[test]
    fn workspace_window_title_uses_node_name_when_available() {
        let context = WorkspaceWindowLaunchContextDto::OpenConnectionInNewProcess {
            connection_id: "conn-1".to_string(),
            node_name: "  Bastion Host  ".to_string(),
            node_ip: Some("10.0.0.1".to_string()),
        };

        assert_eq!(workspace_window_title(&context), "MShellX - Bastion Host");
    }

    #[test]
    fn workspace_window_title_falls_back_when_node_name_empty() {
        let context = WorkspaceWindowLaunchContextDto::OpenConnectionInNewProcess {
            connection_id: "conn-2".to_string(),
            node_name: "   ".to_string(),
            node_ip: None,
        };

        assert_eq!(workspace_window_title(&context), "MShellX Workspace");
    }
}
