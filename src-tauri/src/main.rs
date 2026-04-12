//! Tauri binary entry — delegates to library.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    mshellx_lib::run()
}
