//! MShellX — core library: types, errors, config, API, commands, services, and app entry.

#![deny(clippy::all)]
#![allow(
    clippy::module_name_repetitions,
    clippy::missing_errors_doc,
    clippy::missing_panics_doc
)]

pub mod api;
pub mod application;
pub mod bootstrap;
pub mod config;
pub mod core;
pub mod db;
mod desktop_worker;
pub mod errors;
pub mod infrastructure;
pub mod protocols;
pub mod security;
mod services;
pub mod types;
pub mod utils;

pub use desktop_worker::maybe_run_desktop_worker_from_env;
pub use errors::{AppError, Result};
pub use types::*;
pub use utils::*;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::Manager;

/// Application entry: bootstrap service manager, then run Tauri.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // ❌ 已移除 GPU 强制配置（让 WebView2 自动选择最优渲染方式）

    tauri::Builder::default()
        .setup(|app| {
            #[cfg(debug_assertions)]
            if std::env::var("MSHELLX_OPEN_DEVTOOLS").ok().as_deref() == Some("1") {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }

            let context = bootstrap::AppContext::new().map_err(|e| {
                eprintln!("Failed to create application context: {}", e);
                e
            })?;

            // ✅ 可选日志（说明当前为自动 GPU 模式）
            #[cfg(target_os = "windows")]
            context
                .logging()
                .inner()
                .info_with_source("gpu", "auto (WebView2 decides)");

            let tray_show = MenuItem::with_id(app, "tray-show", "显示主窗口", true, None::<&str>)?;
            let tray_quit = MenuItem::with_id(app, "tray-quit", "退出", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&tray_show, &tray_quit])?;
            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&tray_menu)
                .show_menu_on_left_click(false);
            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            let app_handle = app.handle().clone();
            context.realtime().bind_app_handle(app_handle.clone());

            let context_clone = context.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = context_clone.start().await {
                    log::error!("Failed to start services: {}", e);
                }

                if let Err(e) = context_clone.scheduler().restore_tasks(app_handle).await {
                    log::error!("Failed to restore scheduler tasks: {}", e);
                } else {
                    context_clone
                        .logging()
                        .inner()
                        .info_with_source("scheduler", "Scheduler tasks restored");
                }
            });

            app.manage(context);
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "tray-show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            "tray-quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        })
        .invoke_handler(api::tauri::command_handler!())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
