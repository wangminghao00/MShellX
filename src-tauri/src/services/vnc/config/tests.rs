use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopDisplaySize, DesktopPerformanceProfile, VncAuthMode,
    VncColorLevel, VncConnectOptions, VncCursorMode, VncEncryptionPolicy, VncLaunchWindowMode,
    VncPreferredEncoding, VncScalingMode, VncTlsMode,
};
use flate2::{write::ZlibEncoder, Compression};
use std::io::Write;

use super::{VncRuntimePolicy, VncSessionRequest};
use crate::services::vnc::protocol::{
    PixelFormat, TightDecoder, VNC_ENCODING_COMPRESS_LEVEL_0, VNC_ENCODING_COPY_RECT,
    VNC_ENCODING_CORRE, VNC_ENCODING_CURSOR, VNC_ENCODING_DESKTOP_SIZE,
    VNC_ENCODING_EXTENDED_DESKTOP_SIZE, VNC_ENCODING_HEXTILE, VNC_ENCODING_LAST_RECT,
    VNC_ENCODING_POINTER_POS, VNC_ENCODING_QUALITY_LEVEL_0, VNC_ENCODING_RAW, VNC_ENCODING_RRE,
    VNC_ENCODING_TIGHT, VNC_ENCODING_ZLIB, VNC_ENCODING_ZRLE,
};

fn sample_options() -> VncConnectOptions {
    VncConnectOptions {
        host: "127.0.0.1".to_string(),
        port: 5900,
        username: Some("viewer".to_string()),
        password: None,
        auth_certificate_path: None,
        proxy: None,
        display: DesktopDisplaySize::new(1280, 720),
        launch_window_mode: VncLaunchWindowMode::Normal,
        full_screen_change_resolution: false,
        scaling_mode: VncScalingMode::Fit,
        scale_percent: 125,
        preserve_aspect_ratio: true,
        key_passthrough: true,
        session_preset: DesktopPerformanceProfile::WanBalanced,
        target_fps: 30,
        bandwidth_mode: DesktopBandwidthMode::Auto,
        bandwidth_limit_kib: 0,
        clipboard: true,
        view_only: true,
        shared_session: false,
        preferred_encoding: VncPreferredEncoding::Zrle,
        color_level: VncColorLevel::Medium,
        compression_level: 7,
        quality_level: 5,
        cursor_mode: VncCursorMode::Local,
        auth_mode: VncAuthMode::Auto,
        encryption_policy: VncEncryptionPolicy::ServerChoice,
        tls_mode: VncTlsMode::Auto,
        tls_server_name: None,
        strict_remote_identity: false,
        single_sign_on: false,
        transport_priority: vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()],
        quic_enabled: false,
        nat_mode: "off".to_string(),
        stun_servers: Vec::new(),
        turn_servers: Vec::new(),
        relay_endpoint: None,
        relay_token: None,
        accept_bell: true,
        allow_client_clipboard: true,
        allow_server_clipboard: true,
        send_initial_clipboard: false,
        server_clipboard_grace_time_ms: 1000,
        auto_reconnect: true,
        retry_max_attempts: 3,
        retry_backoff_base_ms: 500,
        retry_backoff_max_ms: 5000,
        retry_jitter_ratio: 0.15,
        keep_alive_interval_secs: 30,
        keep_alive_response_timeout_secs: 30,
        dynamic_resolution: false,
        hide_close_alert: false,
        password_store_offer: true,
        enable_toolbar: true,
        enable_chat: true,
        enable_remote_printing: true,
        change_server_default_printer: true,
        scale_print_output: true,
        share_files: true,
        use_legacy_file_transfer: false,
        session_record_allow_user_control: true,
        session_record_all_sessions: false,
        session_record_encoding_frame_rate: 20,
        session_record_storage_folder: None,
        fetch_dir: None,
        monitor: None,
        use_all_monitors: false,
        full_screen_monitors: Vec::new(),
        scaling_monitors: Vec::new(),
        effective_params: std::collections::BTreeMap::new(),
    }
}

fn sample_request() -> VncSessionRequest {
    VncSessionRequest::from_options(sample_options())
}

#[test]
fn view_only_sessions_disable_input_capabilities() {
    let request = sample_request();
    assert_eq!(request.connection.username.as_deref(), Some("viewer"));
    let capabilities = request.desktop_capabilities();

    assert!(!capabilities.pointer_input);
    assert!(!capabilities.keyboard_input);
    assert!(capabilities.clipboard);
    assert!(!capabilities.remote_resize);
}

#[test]
fn capabilities_reflect_clipboard_direction_and_dynamic_resolution() {
    let mut request = sample_request();
    request.allow_client_clipboard = false;
    request.allow_server_clipboard = false;
    request.connection.clipboard = false;
    request.dynamic_resolution = true;

    let capabilities = request.desktop_capabilities();

    assert!(!capabilities.clipboard);
    assert!(capabilities.remote_resize);
}

#[test]
fn requested_encodings_keep_local_cursor_runtime_compatible() {
    let mut request = sample_request();
    request.preferred_encoding = VncPreferredEncoding::Auto;

    assert_eq!(
        request.requested_encodings(),
        vec![
            VNC_ENCODING_TIGHT,
            VNC_ENCODING_COMPRESS_LEVEL_0 + 7,
            VNC_ENCODING_QUALITY_LEVEL_0 + 5,
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
            VNC_ENCODING_COPY_RECT,
            VNC_ENCODING_CURSOR,
            VNC_ENCODING_POINTER_POS,
            VNC_ENCODING_DESKTOP_SIZE,
            VNC_ENCODING_LAST_RECT,
        ]
    );
}

#[test]
fn requested_encodings_include_extended_desktop_size_when_dynamic_resolution_is_enabled() {
    let mut request = sample_request();
    request.dynamic_resolution = true;

    let encodings = request.requested_encodings();

    assert!(encodings.contains(&VNC_ENCODING_EXTENDED_DESKTOP_SIZE));
    assert!(encodings.contains(&VNC_ENCODING_DESKTOP_SIZE));
}

#[test]
fn requested_encodings_auto_prioritize_tight_for_compatibility() {
    let mut request = sample_request();
    request.preferred_encoding = VncPreferredEncoding::Auto;
    request.cursor_mode = VncCursorMode::Remote;

    assert_eq!(
        request.requested_encodings(),
        vec![
            VNC_ENCODING_TIGHT,
            VNC_ENCODING_COMPRESS_LEVEL_0 + 7,
            VNC_ENCODING_QUALITY_LEVEL_0 + 5,
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
            VNC_ENCODING_COPY_RECT,
            VNC_ENCODING_CURSOR,
            VNC_ENCODING_POINTER_POS,
            VNC_ENCODING_DESKTOP_SIZE,
            VNC_ENCODING_LAST_RECT,
        ]
    );
}

#[test]
fn requested_encodings_prioritize_hextile_when_supported() {
    let mut request = sample_request();
    request.preferred_encoding = VncPreferredEncoding::Hextile;
    request.cursor_mode = VncCursorMode::Remote;

    assert_eq!(
        request.requested_encodings(),
        vec![
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
            VNC_ENCODING_COPY_RECT,
            VNC_ENCODING_CURSOR,
            VNC_ENCODING_POINTER_POS,
            VNC_ENCODING_DESKTOP_SIZE,
            VNC_ENCODING_LAST_RECT,
        ]
    );
}

#[test]
fn requested_encodings_prioritize_zrle_when_supported() {
    let mut request = sample_request();
    request.preferred_encoding = VncPreferredEncoding::Zrle;
    request.cursor_mode = VncCursorMode::Remote;

    assert_eq!(
        request.requested_encodings(),
        vec![
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
            VNC_ENCODING_COPY_RECT,
            VNC_ENCODING_CURSOR,
            VNC_ENCODING_POINTER_POS,
            VNC_ENCODING_DESKTOP_SIZE,
            VNC_ENCODING_LAST_RECT,
        ]
    );
}

#[test]
fn requested_encodings_prioritize_tight_only_when_explicit() {
    let mut request = sample_request();
    request.preferred_encoding = VncPreferredEncoding::Tight;
    request.quality_level = 5;

    assert_eq!(
        request.requested_encodings(),
        vec![
            VNC_ENCODING_TIGHT,
            VNC_ENCODING_COMPRESS_LEVEL_0 + 7,
            VNC_ENCODING_QUALITY_LEVEL_0 + 5,
            VNC_ENCODING_ZRLE,
            VNC_ENCODING_ZLIB,
            VNC_ENCODING_HEXTILE,
            VNC_ENCODING_CORRE,
            VNC_ENCODING_RRE,
            VNC_ENCODING_RAW,
            VNC_ENCODING_COPY_RECT,
            VNC_ENCODING_CURSOR,
            VNC_ENCODING_POINTER_POS,
            VNC_ENCODING_DESKTOP_SIZE,
            VNC_ENCODING_LAST_RECT,
        ]
    );
}

#[test]
fn runtime_policy_defaults_include_stall_detection_budget() {
    let policy = VncRuntimePolicy::default();

    assert!(policy.connect_timeout.as_secs() > 0);
    assert!(policy.target_fps > 0);
    assert_eq!(policy.bandwidth_mode, DesktopBandwidthMode::Unlimited);
    assert_eq!(policy.bandwidth_limit_kib, 0);
    assert!(policy.keepalive_interval.as_secs() > 0);
    assert!(policy.stall_timeout.as_secs() > 0);
    assert!(!policy.reconnect_backoff.is_empty());
}

#[test]
fn session_request_tracks_auth_certificate_and_keepalive_budget() {
    let mut request = sample_request();
    request.auth_certificate_path = Some("custom-ca.pem".to_string());
    request.policy.keepalive_interval = std::time::Duration::from_secs(45);
    request.policy.stall_timeout = std::time::Duration::from_secs(57);

    assert_eq!(
        request.auth_certificate_path.as_deref(),
        Some("custom-ca.pem")
    );
    assert_eq!(request.policy.keepalive_interval.as_secs(), 45);
    assert_eq!(request.policy.stall_timeout.as_secs(), 57);
}

#[test]
fn strict_remote_identity_enforces_encrypted_transport_policy() {
    let mut options = sample_options();
    options.strict_remote_identity = true;
    options.encryption_policy = VncEncryptionPolicy::ServerChoice;

    let request = VncSessionRequest::from_options(options);

    assert!(request.connection.strict_remote_identity);
    assert_eq!(request.connection.tls_validation, "systemOrTrustStore");
    assert_eq!(
        request.encryption_policy,
        VncEncryptionPolicy::RequireEncrypted
    );
    assert_eq!(
        request
            .resolved_params
            .get("encryptionPolicy")
            .and_then(serde_json::Value::as_str),
        Some("requireEncrypted")
    );
    assert_eq!(
        request
            .resolved_params
            .get("strictRemoteIdentity")
            .and_then(serde_json::Value::as_bool),
        Some(true)
    );
}

#[test]
fn requested_pixel_format_tracks_color_level() {
    let mut request = sample_request();

    assert_eq!(request.requested_pixel_format().bits_per_pixel, 8);
    assert_eq!(request.requested_pixel_format().red_max, 7);

    request.color_level = VncColorLevel::Full;
    assert_eq!(request.requested_pixel_format(), PixelFormat::rgba8888());

    request.color_level = VncColorLevel::High;
    assert_eq!(request.requested_pixel_format().bits_per_pixel, 16);
    assert_eq!(request.requested_pixel_format().green_max, 63);

    request.color_level = VncColorLevel::Medium;
    assert_eq!(request.requested_pixel_format().bits_per_pixel, 8);
    assert_eq!(request.requested_pixel_format().red_max, 7);

    request.color_level = VncColorLevel::Low;
    assert_eq!(request.requested_pixel_format().depth, 6);
    assert_eq!(request.requested_pixel_format().blue_max, 3);
}

#[test]
fn tight_decoder_flushes_remaining_output_after_input_is_consumed() {
    let input = vec![0x5A; 9120];
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::fast());
    encoder
        .write_all(&input)
        .expect("test zlib payload should encode");
    let compressed = encoder.finish().expect("zlib payload should finish");

    let mut decoder = TightDecoder::new();
    let output = decoder
        .decompress_into(0, &compressed, input.len())
        .expect("tight decoder should flush full output");

    assert_eq!(output.len(), input.len());
    assert_eq!(output, input);
}
