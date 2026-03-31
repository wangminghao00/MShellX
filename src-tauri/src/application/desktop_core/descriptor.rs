use crate::protocols::shared::desktop::VncConnectOptions;
use crate::types::{
    redact_vnc_value, ConnectionConfigNodeDto, ConnectionProtocol, DesktopSessionDescriptorDto,
    DesktopSessionViewerConfigDto,
};

pub fn build_rdp_descriptor(
    session_id: String,
    connection_id: String,
    config: &ConnectionConfigNodeDto,
    protocol: ConnectionProtocol,
) -> DesktopSessionDescriptorDto {
    DesktopSessionDescriptorDto {
        session_id,
        protocol,
        connection_id,
        host: config.host.clone(),
        port: config.port as u16,
        display_name: config.name.clone(),
        viewer: None,
        vnc_params: None,
        resolved_vnc_params: None,
    }
}

pub fn build_vnc_descriptor(
    session_id: String,
    connection_id: String,
    config: &ConnectionConfigNodeDto,
    protocol: ConnectionProtocol,
    options: &VncConnectOptions,
) -> DesktopSessionDescriptorDto {
    DesktopSessionDescriptorDto {
        session_id,
        protocol,
        connection_id,
        host: config.host.clone(),
        port: config.port as u16,
        display_name: config.name.clone(),
        viewer: Some(DesktopSessionViewerConfigDto {
            launch_window_mode: options.launch_window_mode.label().to_string(),
            launch_width: options.display.width,
            launch_height: options.display.height,
            scaling_mode: options.scaling_mode.label().to_string(),
            scale_percent: options.scale_percent,
            preserve_aspect_ratio: options.preserve_aspect_ratio,
            key_passthrough: options.key_passthrough,
            show_toolbar: options.enable_toolbar,
            view_only: options.view_only,
            map_clipboard: options.clipboard,
            client_clipboard: options.allow_client_clipboard,
            server_clipboard: options.allow_server_clipboard,
            dynamic_resolution: options.dynamic_resolution,
            accept_bell: options.accept_bell,
            hide_close_alert: options.hide_close_alert,
            password_store_offer: options.password_store_offer,
            enable_chat: options.enable_chat,
            enable_remote_printing: options.enable_remote_printing,
            default_printer_preferred: options.change_server_default_printer,
            scale_print_output: options.scale_print_output,
            share_files: options.share_files,
            use_legacy_file_transfer: options.use_legacy_file_transfer,
            allow_recording_control: options.session_record_allow_user_control,
            record_all_sessions: options.session_record_all_sessions,
            recording_frame_rate: options.session_record_encoding_frame_rate,
            recording_storage_folder: options.session_record_storage_folder.clone(),
            fetch_dir: options.fetch_dir.clone(),
            shared_session: options.shared_session,
            cursor_mode: options.cursor_mode.label().to_string(),
        }),
        vnc_params: Some(redact_vnc_value(&options.effective_params_json_value())),
        resolved_vnc_params: Some(redact_vnc_value(&options.resolved_params_json_value())),
    }
}
