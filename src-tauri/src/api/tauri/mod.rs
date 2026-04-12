pub mod ai;
pub mod app_config;
pub mod connections;
pub mod desktop_process;
pub mod desktop_realtime;
pub mod desktop_sessions;
pub mod monitoring;
pub mod port_forwards;
pub mod realtime;
pub mod remote_exec;
pub mod remote_fs;
pub mod runtime_sessions;
pub mod scheduler;
pub mod scripts;
pub mod ssh_known_hosts;
pub mod support;
pub mod system;
pub mod terminal;
pub mod transfer;
pub mod workspace_sessions;
pub mod workspace_windows;

macro_rules! command_handler {
    () => {
        tauri::generate_handler![
            $crate::api::tauri::app_config::config_get,
            $crate::api::tauri::app_config::config_set,
            $crate::api::tauri::app_config::terminal_background_image_save,
            $crate::api::tauri::ai::ai_provider_list,
            $crate::api::tauri::ai::ai_provider_upsert,
            $crate::api::tauri::ai::ai_provider_delete,
            $crate::api::tauri::ai::ai_codex_config_get,
            $crate::api::tauri::ai::ai_codex_config_save,
            $crate::api::tauri::ai::ai_codex_config_patch_toml,
            $crate::api::tauri::ai::ai_vector_store_list,
            $crate::api::tauri::ai::ai_vector_store_upsert,
            $crate::api::tauri::ai::ai_vector_store_delete,
            $crate::api::tauri::ai::ai_source_list,
            $crate::api::tauri::ai::ai_source_upsert,
            $crate::api::tauri::ai::ai_source_delete,
            $crate::api::tauri::ai::ai_source_sync,
            $crate::api::tauri::ai::ai_thread_list,
            $crate::api::tauri::ai::ai_thread_detail,
            $crate::api::tauri::ai::ai_stream_start,
            $crate::api::tauri::ai::ai_stream_cancel,
            $crate::api::tauri::ai::ai_stream_detail,
            $crate::api::tauri::ai::ai_action_submit,
            $crate::api::tauri::connections::connections_list,
            $crate::api::tauri::connections::connections_get,
            $crate::api::tauri::connections::connections_list_profiles,
            $crate::api::tauri::connections::connections_get_profile,
            $crate::api::tauri::connections::connections_tree,
            $crate::api::tauri::connections::connections_list_recent,
            $crate::api::tauri::connections::connections_list_serial_ports,
            $crate::api::tauri::connections::serial_list_ports,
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
            $crate::api::tauri::connections::capabilities_get_registry,
            $crate::api::tauri::workspace_sessions::workspace_sessions_open,
            $crate::api::tauri::workspace_sessions::workspace_sessions_close,
            $crate::api::tauri::workspace_sessions::workspace_sessions_reopen_terminal,
            $crate::api::tauri::runtime_sessions::runtime_sessions_get,
            $crate::api::tauri::runtime_sessions::runtime_sessions_list,
            $crate::api::tauri::ssh_known_hosts::ssh_known_hosts_approve,
            $crate::api::tauri::terminal::terminal_write,
            $crate::api::tauri::terminal::terminal_resize,
            $crate::api::tauri::terminal::terminal_snapshot,
            $crate::api::tauri::desktop_process::desktop_process_spawn,
            $crate::api::tauri::desktop_process::desktop_process_get_launch_context,
            $crate::api::tauri::desktop_realtime::desktop_realtime_config,
            $crate::api::tauri::desktop_sessions::desktop_open,
            $crate::api::tauri::desktop_sessions::desktop_snapshot,
            $crate::api::tauri::desktop_sessions::desktop_reconnect,
            $crate::api::tauri::desktop_sessions::desktop_close,
            $crate::api::tauri::desktop_sessions::desktop_trust_approve,
            $crate::api::tauri::desktop_sessions::desktop_trust_list,
            $crate::api::tauri::desktop_sessions::desktop_trust_revoke,
            $crate::api::tauri::desktop_sessions::desktop_ca_import,
            $crate::api::tauri::desktop_sessions::desktop_ca_list,
            $crate::api::tauri::desktop_sessions::desktop_ca_revoke,
            $crate::api::tauri::remote_exec::remote_exec_run,
            $crate::api::tauri::remote_fs::remote_fs_list_dir,
            $crate::api::tauri::remote_fs::remote_fs_stat,
            $crate::api::tauri::remote_fs::remote_fs_create_dir,
            $crate::api::tauri::remote_fs::remote_fs_create_file,
            $crate::api::tauri::remote_fs::remote_fs_delete,
            $crate::api::tauri::remote_fs::remote_fs_rename,
            $crate::api::tauri::remote_fs::remote_fs_read_file,
            $crate::api::tauri::remote_fs::remote_fs_write_file,
            $crate::api::tauri::remote_fs::remote_fs_clear_finished_transfers,
            $crate::api::tauri::transfer::transfer_upload,
            $crate::api::tauri::transfer::transfer_download,
            $crate::api::tauri::transfer::transfer_upload_entries,
            $crate::api::tauri::transfer::transfer_download_entries,
            $crate::api::tauri::transfer::transfer_cancel,
            $crate::api::tauri::transfer::transfer_list,
            $crate::api::tauri::port_forwards::port_forwards_start_local,
            $crate::api::tauri::port_forwards::port_forwards_start_remote,
            $crate::api::tauri::port_forwards::port_forwards_stop,
            $crate::api::tauri::port_forwards::port_forwards_replace,
            $crate::api::tauri::port_forwards::port_forwards_list,
            $crate::api::tauri::monitoring::monitoring_get_local_system_info,
            $crate::api::tauri::monitoring::monitoring_kill_process,
            $crate::api::tauri::scheduler::scheduler_upsert_task,
            $crate::api::tauri::scheduler::scheduler_remove_task,
            $crate::api::tauri::scheduler::scheduler_run_now,
            $crate::api::tauri::scheduler::scheduler_list_tasks,
            $crate::api::tauri::scheduler::scheduler_list_runs,
            $crate::api::tauri::scripts::scripts_list,
            $crate::api::tauri::scripts::scripts_get,
            $crate::api::tauri::scripts::scripts_upsert,
            $crate::api::tauri::scripts::scripts_delete,
            $crate::api::tauri::scripts::scripts_replace,
            $crate::api::tauri::system::system_get_install_dir,
            $crate::api::tauri::system::system_get_host_environment,
            $crate::api::tauri::system::system_exit_application,
            $crate::api::tauri::system::system_cancel_application_exit,
            $crate::api::tauri::system::system_open_external_url,
            $crate::api::tauri::realtime::realtime_get_config,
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
