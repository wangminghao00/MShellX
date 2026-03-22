pub mod connections;
pub mod desktop_sessions;
pub mod logging;
pub mod monitoring;
pub mod port_forwards;
pub mod remote_exec;
pub mod remote_fs;
pub mod runtime_sessions;
pub mod scheduler;
pub mod settings;
pub mod scripts;
pub mod ssh_known_hosts;
pub mod support;
pub mod system;
pub mod terminal_sessions;
pub mod workspace_windows;

macro_rules! command_handler {
    () => {
        tauri::generate_handler![
            $crate::api::tauri::connections::connections_list,
            $crate::api::tauri::connections::connections_get,
            $crate::api::tauri::connections::connections_list_profiles,
            $crate::api::tauri::connections::connections_get_profile,
            $crate::api::tauri::connections::connections_tree,
            $crate::api::tauri::connections::connections_list_recent,
            $crate::api::tauri::connections::connections_record_history,
            $crate::api::tauri::connections::connections_delete_history,
            $crate::api::tauri::connections::connections_clear_history,
            $crate::api::tauri::connections::connections_export,
            $crate::api::tauri::connections::connections_create_folder,
            $crate::api::tauri::connections::connections_update_folder,
            $crate::api::tauri::connections::connections_create_profile,
            $crate::api::tauri::connections::connections_update_profile,
            $crate::api::tauri::connections::connections_delete,
            $crate::api::tauri::connections::connections_import,
            $crate::api::tauri::logging::logs_get,
            $crate::api::tauri::logging::logs_clear,
            $crate::api::tauri::logging::logs_set_enabled,
            $crate::api::tauri::runtime_sessions::runtime_sessions_open_connection,
            $crate::api::tauri::runtime_sessions::runtime_sessions_open,
            $crate::api::tauri::runtime_sessions::runtime_sessions_close,
            $crate::api::tauri::runtime_sessions::runtime_sessions_reconnect,
            $crate::api::tauri::runtime_sessions::runtime_sessions_get,
            $crate::api::tauri::runtime_sessions::runtime_sessions_list,
            $crate::api::tauri::runtime_sessions::runtime_sessions_peek_startup_vnc_cli_request,
            $crate::api::tauri::runtime_sessions::runtime_sessions_launch_startup_vnc_cli_request,
            $crate::api::tauri::ssh_known_hosts::ssh_known_hosts_approve,
            $crate::api::tauri::terminal_sessions::terminal_sessions_open,
            $crate::api::tauri::terminal_sessions::terminal_sessions_snapshot,
            $crate::api::tauri::terminal_sessions::terminal_sessions_write,
            $crate::api::tauri::terminal_sessions::terminal_sessions_resize,
            $crate::api::tauri::desktop_sessions::desktop_sessions_open,
            $crate::api::tauri::desktop_sessions::desktop_sessions_attach_viewer,
            $crate::api::tauri::desktop_sessions::desktop_sessions_detach_viewer,
            $crate::api::tauri::desktop_sessions::desktop_sessions_send_pointer,
            $crate::api::tauri::desktop_sessions::desktop_sessions_send_key,
            $crate::api::tauri::desktop_sessions::desktop_sessions_set_clipboard,
            $crate::api::tauri::desktop_sessions::desktop_sessions_resize,
            $crate::api::tauri::desktop_sessions::desktop_sessions_refresh,
            $crate::api::tauri::desktop_sessions::desktop_sessions_set_fullscreen,
            $crate::api::tauri::desktop_sessions::desktop_sessions_set_display_paused,
            $crate::api::tauri::desktop_sessions::desktop_sessions_set_profile,
            $crate::api::tauri::desktop_sessions::desktop_sessions_set_target_fps,
            $crate::api::tauri::desktop_sessions::desktop_sessions_configure_bandwidth,
            $crate::api::tauri::desktop_sessions::desktop_sessions_report_viewer_stats,
            $crate::api::tauri::desktop_sessions::desktop_sessions_snapshot,
            $crate::api::tauri::desktop_sessions::desktop_sessions_approve_vnc_certificate,
            $crate::api::tauri::desktop_sessions::desktop_sessions_list_vnc_certificates,
            $crate::api::tauri::desktop_sessions::desktop_sessions_revoke_vnc_certificate,
            $crate::api::tauri::desktop_sessions::desktop_sessions_import_vnc_custom_ca,
            $crate::api::tauri::desktop_sessions::desktop_sessions_list_vnc_custom_cas,
            $crate::api::tauri::desktop_sessions::desktop_sessions_revoke_vnc_custom_ca,
            $crate::api::tauri::desktop_sessions::desktop_sessions_reconnect_now,
            $crate::api::tauri::desktop_sessions::desktop_sessions_route_probe,
            $crate::api::tauri::desktop_sessions::desktop_sessions_transfer_file,
            $crate::api::tauri::remote_exec::remote_exec_run,
            $crate::api::tauri::remote_fs::remote_fs_list_dir,
            $crate::api::tauri::remote_fs::remote_fs_stat,
            $crate::api::tauri::remote_fs::remote_fs_create_dir,
            $crate::api::tauri::remote_fs::remote_fs_delete,
            $crate::api::tauri::remote_fs::remote_fs_rename,
            $crate::api::tauri::remote_fs::remote_fs_upload,
            $crate::api::tauri::remote_fs::remote_fs_upload_entries,
            $crate::api::tauri::remote_fs::remote_fs_download,
            $crate::api::tauri::remote_fs::remote_fs_download_entries,
            $crate::api::tauri::remote_fs::remote_fs_cancel_transfer,
            $crate::api::tauri::remote_fs::remote_fs_list_transfer_tasks,
            $crate::api::tauri::remote_fs::remote_fs_clear_finished_transfers,
            $crate::api::tauri::port_forwards::port_forwards_start_local,
            $crate::api::tauri::port_forwards::port_forwards_start_remote,
            $crate::api::tauri::port_forwards::port_forwards_stop,
            $crate::api::tauri::port_forwards::port_forwards_list,
            $crate::api::tauri::monitoring::monitoring_get_local_system_info,
            $crate::api::tauri::monitoring::monitoring_kill_process,
            $crate::api::tauri::monitoring::monitoring_get_remote_summary,
            $crate::api::tauri::monitoring::monitoring_get_remote_system_info,
            $crate::api::tauri::monitoring::monitoring_get_remote_process_detail,
            $crate::api::tauri::scheduler::scheduler_upsert_task,
            $crate::api::tauri::scheduler::scheduler_remove_task,
            $crate::api::tauri::scheduler::scheduler_run_now,
            $crate::api::tauri::scheduler::scheduler_list_tasks,
            $crate::api::tauri::scheduler::scheduler_list_runs,
            $crate::api::tauri::settings::settings_get_app_config,
            $crate::api::tauri::settings::settings_save_app_config,
            $crate::api::tauri::scripts::scripts_list,
            $crate::api::tauri::scripts::scripts_create,
            $crate::api::tauri::scripts::scripts_update,
            $crate::api::tauri::scripts::scripts_delete,
            $crate::api::tauri::scripts::scripts_replace_all,
            $crate::api::tauri::system::system_get_install_dir,
            $crate::api::tauri::system::system_get_startup_performance_profile,
            $crate::api::tauri::system::system_set_startup_performance_profile,
            $crate::api::tauri::workspace_windows::workspace_windows_create_intent,
            $crate::api::tauri::workspace_windows::workspace_windows_claim_intent,
            $crate::api::tauri::workspace_windows::workspace_windows_commit_intent,
            $crate::api::tauri::workspace_windows::workspace_windows_abort_intent,
            $crate::api::tauri::workspace_windows::workspace_windows_get_intent,
            $crate::api::tauri::workspace_windows::workspace_windows_spawn_process,
            $crate::api::tauri::workspace_windows::workspace_windows_get_launch_context,
        ]
    };
}

pub(crate) use command_handler;



