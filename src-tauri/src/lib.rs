//! MShellX - core library: types, errors, config, API, commands, services, and app entry.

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

use anyhow::anyhow;
use tauri::{utils::config::WindowConfig, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::api::tauri::system::{read_startup_performance_profile, StartupPerformanceProfile};

const LOW_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";
const VITE_SHELL_ENV: &str = "MSHELLX_FRONTEND_SHELL";
const VITE_SHELL_VALUE: &str = "vite-shell";
const NEXT_EXPORT_VALUE: &str = "next-export";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FrontendShell {
    NextExport,
    ViteShell,
}

fn active_frontend_shell() -> FrontendShell {
    match std::env::var(VITE_SHELL_ENV).ok().as_deref() {
        Some(NEXT_EXPORT_VALUE) => FrontendShell::NextExport,
        Some(VITE_SHELL_VALUE) => FrontendShell::ViteShell,
        _ => FrontendShell::ViteShell,
    }
}

fn should_debug_window(label: &str) -> bool {
    cfg!(debug_assertions) && (label == "main" || label.starts_with("workspace-intent-"))
}

fn build_main_window_url() -> WebviewUrl {
    let direct_workspace_route = bootstrap::parse_launch_context_from_env().is_some();
    let frontend_shell = active_frontend_shell();

    #[cfg(debug_assertions)]
    {
        let url = match frontend_shell {
            FrontendShell::ViteShell => {
                if direct_workspace_route {
                    "http://localhost:3100/#/workspace"
                } else {
                    "http://localhost:3100/#/home"
                }
            }
            FrontendShell::NextExport => {
                if direct_workspace_route {
                    "http://localhost:3000/workspace"
                } else {
                    "http://localhost:3000"
                }
            }
        };
        return WebviewUrl::External(url.parse().expect("invalid dev url"));
    }

    #[cfg(not(debug_assertions))]
    {
        let path = match frontend_shell {
            FrontendShell::ViteShell => {
                if direct_workspace_route {
                    "index.html#/workspace"
                } else {
                    "index.html#/home"
                }
            }
            FrontendShell::NextExport => {
                if direct_workspace_route {
                    "workspace.html"
                } else {
                    "index.html"
                }
            }
        };
        WebviewUrl::App(path.into())
    }
}

fn clone_main_window_config<R: tauri::Runtime>(app: &tauri::App<R>) -> tauri::Result<WindowConfig> {
    app.config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .cloned()
        .ok_or_else(|| tauri::Error::Anyhow(anyhow!("main window config is missing")))
}

fn create_main_window<R: tauri::Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    let startup_profile = read_startup_performance_profile();
    let mut window_config = clone_main_window_config(app)?;
    window_config.url = build_main_window_url();

    #[cfg(target_os = "windows")]
    {
        if startup_profile == StartupPerformanceProfile::Low {
            window_config.additional_browser_args = Some(LOW_BROWSER_ARGS.to_string());
        }
    }

    WebviewWindowBuilder::from_config(app.handle(), &window_config)?.build()?;
    Ok(())
}

/// Application entry: bootstrap shell context, then run Tauri.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let context = bootstrap::AppContext::new().map_err(|error| {
                eprintln!("Failed to create shell application context: {}", error);
                Box::<dyn std::error::Error>::from(error)
            })?;
            app.manage(context);

            create_main_window(app)?;

            #[cfg(debug_assertions)]
            if std::env::var("MSHELLX_OPEN_DEVTOOLS").ok().as_deref() == Some("1") {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }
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
                if let Err(error) = context.window_leases().register_window_label(webview.label()) {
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
                        log::warn!("[window-lifecycle] destroyed label={}", window.label());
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
                    log::info!("[window-lifecycle] lease-released label={}", window.label());
                }
            }
        })
        .invoke_handler(api::tauri::command_handler!())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
