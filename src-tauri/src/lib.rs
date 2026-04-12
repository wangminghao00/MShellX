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
pub mod db;
pub mod errors;
pub mod host;
pub mod infrastructure;
pub mod protocols;
pub mod security;
mod services;
pub mod types;
pub mod utils;

pub use errors::{AppError, Result};
use host::supports_tray;
pub use types::*;
pub use utils::*;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::Manager;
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
    let Some(icon) = app.default_window_icon().cloned() else {
        log::warn!("Skip tray setup: missing default window icon");
        return Ok(());
    };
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
                if let Some(context) = app_handle.try_state::<bootstrap::AppContext>() {
                    context.begin_application_shutdown(app_handle.clone());
                } else {
                    app_handle.exit(0);
                }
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
                if let Some(context) = handle.try_state::<bootstrap::AppContext>() {
                    context.begin_application_shutdown(handle.clone());
                } else {
                    handle.exit(0);
                }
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
                .level(log::LevelFilter::Warn)
                .level_for("mshellx::ai", log::LevelFilter::Info)
                .level_for("mshellx_lib::ai", log::LevelFilter::Info)
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::Folder {
                        path: host::resolve_host_paths().log_dir,
                        file_name: None,
                    }),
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
            context.bind_realtime_services(app.handle().clone());
            context.start_background_tasks();
            app.manage(context);
            if let Err(error) = setup_app_tray(app) {
                log::warn!("Skip tray setup due to initialization error: {}", error);
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished {
                let context = webview.app_handle().state::<bootstrap::AppContext>();
                context
                    .window_registry()
                    .register_window_label(webview.label());
                context.mark_window_ready(webview.label());
                if webview.label() == "main" {
                    mark_smoke_ready(&webview.app_handle());
                }
            }
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let context = window.app_handle().state::<bootstrap::AppContext>();
                context.clear_window_state(window.label());
                if window.label() == "main" {
                    context.begin_application_shutdown(window.app_handle().clone());
                } else {
                    let desktop_sessions = context.desktop_sessions().clone();
                    let app_handle = window.app_handle().clone();
                    let window_label = window.label().to_string();
                    tauri::async_runtime::spawn(async move {
                        let _ = desktop_sessions
                            .close_window_sessions(&app_handle, &window_label)
                            .await;
                    });
                }
            }
        })
        .invoke_handler(api::tauri::command_handler!())
        .run(tauri::generate_context!())
        .unwrap_or_else(|error| {
            eprintln!("error while running tauri application: {error}");
            std::process::exit(1);
        });
}
