//! MShellX — core library: types, errors, config, API, commands, services, and app entry.

#![deny(clippy::all)]
#![allow(
    clippy::module_name_repetitions,
    clippy::missing_errors_doc,
    clippy::missing_panics_doc
)]

pub mod ai;
pub mod api;
pub mod application;
pub mod bootstrap;
pub mod config;
pub mod core;
pub mod daemon;
pub mod db;
pub mod errors;
pub mod host;
pub mod infrastructure;
pub mod protocols;
pub mod security;
mod services;
pub mod types;
pub mod utils;

pub use daemon::maybe_run_backend_daemon_from_env;
pub use errors::{AppError, Result};
use host::supports_tray;
pub use types::*;
pub use utils::*;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{Emitter, Manager};
use tauri_plugin_log::{Target, TargetKind};

struct AppTray {
    _tray: tauri::tray::TrayIcon<tauri::Wry>,
}

static SMOKE_EXIT_SCHEDULED: AtomicBool = AtomicBool::new(false);

fn show_main_window(window: &tauri::WebviewWindow<tauri::Wry>) {
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

fn setup_app_tray(
    app: &tauri::App<tauri::Wry>,
) -> std::result::Result<(), Box<dyn std::error::Error>> {
    if !supports_tray() {
        return Ok(());
    }

    let menu = tauri::menu::MenuBuilder::new(app)
        .text("tray-show", "Show MShellX")
        .separator()
        .text("tray-quit", "Quit")
        .build()?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("Missing default tray icon")?;
    let tray = tauri::tray::TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .icon(icon)
        .tooltip("MShellX")
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id().as_ref() {
            "tray-show" => {
                if let Some(window) = app_handle.get_webview_window("main") {
                    show_main_window(&window);
                }
            }
            "tray-quit" => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    show_main_window(&window);
                }
            }
        })
        .build(app)?;
    app.manage(AppTray { _tray: tray });
    Ok(())
}

fn should_debug_window(label: &str) -> bool {
    cfg!(debug_assertions) && (label == "main" || label.starts_with("workspace-intent-"))
}

fn emit_desktop_debug(
    app_handle: &tauri::AppHandle<tauri::Wry>,
    source: &str,
    message: &str,
    label: Option<String>,
    data: serde_json::Value,
) {
    let _ = app_handle.emit(
        "mshellx://desktop-window-debug",
        serde_json::json!({
            "source": source,
            "message": message,
            "label": label,
            "data": data,
        }),
    );
}

fn smoke_ready_file() -> Option<std::path::PathBuf> {
    std::env::var_os("MSHELLX_SMOKE_READY_FILE").map(std::path::PathBuf::from)
}

fn smoke_auto_exit_delay() -> Option<Duration> {
    std::env::var("MSHELLX_SMOKE_AUTO_EXIT_MS")
        .ok()
        .and_then(|value| value.trim().parse::<u64>().ok())
        .filter(|value| *value > 0)
        .map(Duration::from_millis)
}

fn mark_smoke_ready(app_handle: &tauri::AppHandle<tauri::Wry>) {
    if let Some(path) = smoke_ready_file() {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&path, b"ready");
    }

    if let Some(delay) = smoke_auto_exit_delay() {
        if !SMOKE_EXIT_SCHEDULED.swap(true, Ordering::SeqCst) {
            let handle = app_handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(delay);
                handle.exit(0);
            });
        }
    }
}

/// Application entry: bootstrap shell context, then run Tauri.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    SMOKE_EXIT_SCHEDULED.store(false, Ordering::SeqCst);
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::LogDir { file_name: None }),
                    Target::new(TargetKind::Webview),
                ])
                .build(),
        )
        .setup(|app| {
            #[cfg(debug_assertions)]
            if std::env::var("MSHELLX_OPEN_DEVTOOLS").ok().as_deref() == Some("1") {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }

            let context = bootstrap::AppContext::new().map_err(|error| {
                eprintln!("Failed to create shell application context: {}", error);
                Box::<dyn std::error::Error>::from(error)
            })?;
            context
                .desktop_realtime()
                .bind_app_handle(app.handle().clone());
            app.manage(context);
            setup_app_tray(app)?;
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if should_debug_window(webview.label()) {
                eprintln!(
                    "[window-lifecycle] page-load label={} event={:?} url={}",
                    webview.label(),
                    payload.event(),
                    payload.url()
                );
                emit_desktop_debug(
                    &webview.app_handle(),
                    "window-lifecycle",
                    "page-load",
                    Some(webview.label().to_string()),
                    serde_json::json!({
                        "event": format!("{:?}", payload.event()),
                        "url": payload.url().to_string(),
                    }),
                );
                log::info!(
                    "[window-lifecycle] page-load label={} event={:?} url={}",
                    webview.label(),
                    payload.event(),
                    payload.url()
                );
            }
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let context = webview.app_handle().state::<bootstrap::AppContext>();
                if let Err(error) = context
                    .window_leases()
                    .register_window_label(webview.label())
                {
                    log::warn!("Register shell window lease failed: {}", error);
                } else if should_debug_window(webview.label()) {
                    emit_desktop_debug(
                        &webview.app_handle(),
                        "window-lifecycle",
                        "lease-registered",
                        Some(webview.label().to_string()),
                        serde_json::json!({}),
                    );
                    log::info!(
                        "[window-lifecycle] lease-registered label={}",
                        webview.label()
                    );
                }
                if webview.label() == "main" {
                    mark_smoke_ready(&webview.app_handle());
                }
            }
        })
        .on_window_event(|window, event| {
            if should_debug_window(window.label()) {
                match event {
                    tauri::WindowEvent::CloseRequested { .. } => {
                        eprintln!(
                            "[window-lifecycle] close-requested label={}",
                            window.label()
                        );
                        emit_desktop_debug(
                            &window.app_handle(),
                            "window-lifecycle",
                            "close-requested",
                            Some(window.label().to_string()),
                            serde_json::json!({}),
                        );
                        log::warn!(
                            "[window-lifecycle] close-requested label={}",
                            window.label()
                        );
                    }
                    tauri::WindowEvent::Destroyed => {
                        eprintln!("[window-lifecycle] destroyed label={}", window.label());
                        emit_desktop_debug(
                            &window.app_handle(),
                            "window-lifecycle",
                            "destroyed",
                            Some(window.label().to_string()),
                            serde_json::json!({}),
                        );
                        log::warn!("[window-lifecycle] destroyed label={}", window.label());
                    }
                    tauri::WindowEvent::Focused(focused) => {
                        eprintln!(
                            "[window-lifecycle] focus-changed label={} focused={}",
                            window.label(),
                            focused
                        );
                        emit_desktop_debug(
                            &window.app_handle(),
                            "window-lifecycle",
                            "focus-changed",
                            Some(window.label().to_string()),
                            serde_json::json!({ "focused": focused }),
                        );
                        log::info!(
                            "[window-lifecycle] focus-changed label={} focused={}",
                            window.label(),
                            focused
                        );
                    }
                    _ => {}
                }
            }
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let context = window.app_handle().state::<bootstrap::AppContext>();
                if let Err(error) = context.window_leases().release_window_label(window.label()) {
                    log::warn!("Release shell window lease failed: {}", error);
                } else if should_debug_window(window.label()) {
                    eprintln!("[window-lifecycle] lease-released label={}", window.label());
                    emit_desktop_debug(
                        &window.app_handle(),
                        "window-lifecycle",
                        "lease-released",
                        Some(window.label().to_string()),
                        serde_json::json!({}),
                    );
                    log::info!("[window-lifecycle] lease-released label={}", window.label());
                }
                let desktop_sessions = context.desktop_sessions().clone();
                let app_handle = window.app_handle().clone();
                let window_label = window.label().to_string();
                tauri::async_runtime::spawn(async move {
                    let _ = desktop_sessions
                        .close_window_sessions(&app_handle, &window_label)
                        .await;
                });
            }
        })
        .invoke_handler(api::tauri::command_handler!())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
