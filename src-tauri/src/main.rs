//! Tauri binary entry — delegates to library.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(exit_code) = mshellx_lib::maybe_run_backend_daemon_from_env() {
        std::process::exit(exit_code);
    }
    if let Some(exit_code) = mshellx_lib::maybe_run_codex_mcp_server_from_env() {
        std::process::exit(exit_code);
    }
    if let Some(exit_code) = mshellx_lib::maybe_run_agent_worker_from_env() {
        std::process::exit(exit_code);
    }
    mshellx_lib::run()
}
