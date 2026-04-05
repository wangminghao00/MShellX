//! Tauri binary entry — delegates to library.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(exit_code) = mshellx_lib::ai::mcp::maybe_run_stdio_bridge_from_args() {
        std::process::exit(exit_code);
    }
    if let Some(exit_code) = mshellx_lib::maybe_run_backend_daemon_from_env() {
        std::process::exit(exit_code);
    }
    mshellx_lib::run()
}
