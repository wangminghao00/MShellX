use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ok_empty, ok_local};
use crate::bootstrap::AppContext;
use crate::errors::Result;
use crate::host::{resolve_host_environment, HostEnvironmentDto};
use std::process::Command;

#[tauri::command]
pub fn system_get_install_dir(locale: Option<String>) -> Result<ApiResponse<String>> {
    ok_local(
        locale,
        (|| {
            let exe = std::env::current_exe().map_err(|error| {
                crate::errors::AppError::Other(format!(
                    "Resolve current executable path failed: {error}"
                ))
            })?;
            let install_dir = exe.parent().ok_or_else(|| {
                crate::errors::AppError::Other("Resolve install directory failed".into())
            })?;
            Ok(install_dir.to_string_lossy().to_string())
        })(),
    )
}

#[tauri::command]
pub fn system_get_host_environment(
    locale: Option<String>,
) -> Result<ApiResponse<HostEnvironmentDto>> {
    ok_local(locale, Ok(resolve_host_environment()))
}

#[tauri::command]
pub async fn system_exit_application(
    app_handle: tauri::AppHandle,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    context.begin_application_shutdown(app_handle);
    ok_empty(locale, Ok(()))
}

#[tauri::command]
pub fn system_cancel_application_exit(
    window: tauri::WebviewWindow,
    locale: Option<String>,
    context: tauri::State<'_, AppContext>,
) -> Result<ApiResponse<()>> {
    context.clear_application_exit_request(window.label());
    ok_empty(locale, Ok(()))
}

#[tauri::command]
pub fn system_open_external_url(url: String, locale: Option<String>) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        (|| {
            let url = url.trim();
            if url.is_empty() {
                return Err(crate::errors::AppError::InvalidArgumentRequired("url"));
            }
            if !(url.starts_with("http://") || url.starts_with("https://")) {
                return Err(crate::errors::AppError::InvalidPayload(
                    "url must start with http:// or https://".to_string(),
                ));
            }
            open_external_url(url)
        })(),
    )
}

fn open_external_url(url: &str) -> Result<()> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn()
            .map_err(|error| {
                crate::errors::AppError::Other(format!(
                    "Open external url with system browser failed: {error}"
                ))
            })?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open").arg(url).spawn().map_err(|error| {
            crate::errors::AppError::Other(format!(
                "Open external url with system browser failed: {error}"
            ))
        })?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open").arg(url).spawn().map_err(|error| {
            crate::errors::AppError::Other(format!(
                "Open external url with system browser failed: {error}"
            ))
        })?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Err(crate::errors::AppError::Other(
        "Current platform does not support opening external URL".into(),
    ))
}
