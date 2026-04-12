use crate::api::response::{ApiLocale, ApiResponse};
use crate::errors::{AppError, Result};
use std::path::PathBuf;
use std::sync::mpsc;
use std::time::Duration;
use tauri::Manager;

#[derive(Debug, Clone, Copy, Default)]
pub(crate) struct AppWindowBuildOptions {
    pub decorations: Option<bool>,
    pub inner_size: Option<(f64, f64)>,
    pub center: bool,
}

pub(crate) fn resolve_api_locale(locale: Option<String>) -> ApiLocale {
    ApiLocale::parse(locale)
}

pub(crate) fn local_response<T>(locale: Option<String>, result: Result<T>) -> ApiResponse<T> {
    let locale = resolve_api_locale(locale);
    match result {
        Ok(value) => ApiResponse::success(value),
        Err(error) => ApiResponse::error(error.code(), error.localized_message(locale)),
    }
}

pub(crate) fn empty_response(locale: Option<String>, result: Result<()>) -> ApiResponse<()> {
    let locale = resolve_api_locale(locale);
    match result {
        Ok(()) => ApiResponse::empty(),
        Err(error) => ApiResponse::error(error.code(), error.localized_message(locale)),
    }
}

pub(crate) fn ok_local<T>(locale: Option<String>, result: Result<T>) -> Result<ApiResponse<T>> {
    Ok(local_response(locale, result))
}

pub(crate) fn ok_empty(locale: Option<String>, result: Result<()>) -> Result<ApiResponse<()>> {
    Ok(empty_response(locale, result))
}

pub(crate) fn require_non_blank(value: &str, field: &str) -> Result<()> {
    if value.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired(field));
    }
    Ok(())
}

pub(crate) fn ensure_non_blank(value: &str, field: &str) -> Result<()> {
    require_non_blank(value, field)
}

pub(crate) fn normalize_required_string(value: String, field: &str) -> Result<String> {
    let trimmed = value.trim();
    require_non_blank(trimmed, field)?;
    Ok(trimmed.to_string())
}

pub(crate) fn build_app_window_with_retry(
    app: &tauri::AppHandle,
    label: &str,
    title: String,
    operation: &str,
    options: AppWindowBuildOptions,
) -> Result<()> {
    let mut last_error = String::new();
    for attempt in 1..=4 {
        if app.get_webview_window(label).is_some() {
            return Ok(());
        }
        match build_app_window_on_main_thread(app, label, &title, options) {
            Ok(_window) => return Ok(()),
            Err(detail) => {
                last_error = detail.clone();
                if attempt < 4 && should_retry_webview_build_error(&detail) {
                    log::warn!(
                        "[window-open] operation={} label={} attempt={} detail={}",
                        operation,
                        label,
                        attempt,
                        detail
                    );
                    if let Some(window) = app.get_webview_window(label) {
                        let _ = window.close();
                    }
                    std::thread::sleep(Duration::from_millis(120 * attempt as u64));
                    continue;
                }
                break;
            }
        }
    }

    Err(AppError::Other(format!("{operation} failed: {last_error}")))
}

fn build_app_window_on_main_thread(
    app: &tauri::AppHandle,
    label: &str,
    title: &str,
    options: AppWindowBuildOptions,
) -> std::result::Result<(), String> {
    let data_directory = detached_webview_data_directory();
    let (tx, rx) = mpsc::channel::<std::result::Result<(), String>>();
    let app_handle = app.clone();
    let label = label.to_string();
    let title = title.to_string();
    app.run_on_main_thread(move || {
        let mut builder = tauri::WebviewWindowBuilder::new(
            &app_handle,
            &label,
            tauri::WebviewUrl::App("index.html".into()),
        )
        .title(title);
        if let Some(decorations) = options.decorations {
            builder = builder.decorations(decorations);
        }
        if let Some((width, height)) = options.inner_size {
            builder = builder.inner_size(width, height);
        }
        if options.center {
            builder = builder.center();
        }
        if let Some(data_directory) = data_directory.clone() {
            builder = builder.data_directory(data_directory);
        }
        let result = builder
            .build()
            .map(|_| ())
            .map_err(|error| error.to_string());
        let _ = tx.send(result);
    })
    .map_err(|error| format!("schedule webview build on main thread failed: {error}"))?;

    rx.recv_timeout(Duration::from_secs(8))
        .map_err(|error| format!("main-thread webview build wait timeout: {error}"))?
}

fn detached_webview_data_directory() -> Option<PathBuf> {
    let path = crate::host::resolve_app_data_dir()
        .join("webview2")
        .join("detached");
    std::fs::create_dir_all(&path).ok()?;
    Some(path)
}

fn should_retry_webview_build_error(detail: &str) -> bool {
    let lower = detail.to_ascii_lowercase();
    lower.contains("0x8007139f")
        || lower.contains("webview2 error")
        || detail.contains("组或资源的状态不是执行请求操作的正确状态")
        || lower.contains("main-thread webview build wait timeout")
}
