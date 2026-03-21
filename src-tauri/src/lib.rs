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
pub mod daemon;
pub mod db;
mod desktop_worker;
pub mod errors;
pub mod infrastructure;
pub mod protocols;
pub mod security;
mod services;
pub mod types;
pub mod utils;

pub use daemon::maybe_run_backend_daemon_from_env;
pub use desktop_worker::maybe_run_desktop_worker_from_env;
pub use errors::{AppError, Result};
pub use types::*;
pub use utils::*;

use tauri::Manager;

fn should_debug_window(label: &str) -> bool {
    cfg!(debug_assertions) && (label == "main" || label.starts_with("workspace-intent-"))
}

/// Application entry: bootstrap shell context, then run Tauri.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
            app.manage(context);
            Ok(())
        })
        .on_page_load(|webview, payload| {
            if should_debug_window(webview.label()) {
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
                    log::info!(
                        "[window-lifecycle] lease-registered label={}",
                        webview.label()
                    );
                }
            }
        })
        .on_window_event(|window, event| {
            if should_debug_window(window.label()) {
                match event {
                    tauri::WindowEvent::CloseRequested { .. } => {
                        log::warn!(
                            "[window-lifecycle] close-requested label={}",
                            window.label()
                        );
                    }
                    tauri::WindowEvent::Destroyed => {
                        log::warn!(
                            "[window-lifecycle] destroyed label={}",
                            window.label()
                        );
                    }
                    tauri::WindowEvent::Focused(focused) => {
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
                    log::info!(
                        "[window-lifecycle] lease-released label={}",
                        window.label()
                    );
                }
            }
        })
        .invoke_handler(api::tauri::command_handler!())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

