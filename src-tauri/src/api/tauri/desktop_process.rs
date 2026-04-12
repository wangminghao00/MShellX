use crate::api::response::ApiResponse;
use crate::api::tauri::support::{build_app_window_with_retry, ok_local, AppWindowBuildOptions};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::types::{
    DesktopProcessLaunchContextDto, DesktopProcessSpawnRequest, DesktopProcessSpawnResultDto,
};
use std::time::Duration;
use tauri::Manager;

#[tauri::command]
pub async fn desktop_process_spawn(
    request: DesktopProcessSpawnRequest,
    app: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<DesktopProcessSpawnResultDto>> {
    let result = spawn_desktop_process(request, &app, &context).await;
    ok_local(locale, result)
}

#[tauri::command]
pub async fn desktop_process_get_launch_context(
    window: tauri::WebviewWindow,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<Option<DesktopProcessLaunchContextDto>>> {
    ok_local(
        locale,
        Ok(context.take_desktop_launch_context_for_label(window.label())),
    )
}

async fn spawn_desktop_process(
    request: DesktopProcessSpawnRequest,
    app: &tauri::AppHandle,
    context: &AppContext,
) -> Result<DesktopProcessSpawnResultDto> {
    let window_label = format!("desktop-window-{}", crate::utils::generate_id());
    let window_title = desktop_window_title(&request.launch_context);
    let gate = context.window_build_gate();
    let _gate = gate.lock().await;
    context.prepare_window_ready_wait(&window_label);
    context.set_desktop_launch_context_for_label(window_label.clone(), request.launch_context);
    if let Err(error) = build_app_window_with_retry(
        app,
        window_label.as_str(),
        window_title,
        "Open desktop window",
        AppWindowBuildOptions::default(),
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
    Ok(DesktopProcessSpawnResultDto { pid: None })
}

fn desktop_window_title(context: &DesktopProcessLaunchContextDto) -> String {
    context
        .preferred_title
        .as_deref()
        .map(str::trim)
        .filter(|title| !title.is_empty())
        .map(|title| format!("MShellX - {title}"))
        .unwrap_or_else(|| "MShellX Desktop".to_string())
}

#[cfg(test)]
mod tests {
    use super::desktop_window_title;
    use crate::types::{ConnectionProtocol, DesktopProcessLaunchContextDto};

    #[test]
    fn desktop_window_title_uses_preferred_title_when_present() {
        let context = DesktopProcessLaunchContextDto {
            connection_id: "conn-1".to_string(),
            protocol: ConnectionProtocol::Rdp,
            preferred_title: Some("  Production RDP  ".to_string()),
        };

        assert_eq!(desktop_window_title(&context), "MShellX - Production RDP");
    }

    #[test]
    fn desktop_window_title_falls_back_to_default() {
        let context = DesktopProcessLaunchContextDto {
            connection_id: "conn-2".to_string(),
            protocol: ConnectionProtocol::Vnc,
            preferred_title: Some("   ".to_string()),
        };

        assert_eq!(desktop_window_title(&context), "MShellX Desktop");
    }
}
