use super::{
    connect_status_message, format_proxy_authority, frame_request_period, is_session_stalled,
    route_label, socks5_reply_message, stall_check_period, stalled_runtime_error,
    BandwidthLimiter, VncInteractionState, AUTO_BANDWIDTH_MIN_KIB_PER_SEC,
};
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopDisplaySize, DesktopPerformanceProfile, DesktopProxyOptions,
    DesktopProxyType, VncAuthMode, VncColorLevel, VncConnectOptions, VncCursorMode,
    VncEncryptionPolicy, VncLaunchWindowMode, VncPreferredEncoding, VncScalingMode, VncTlsMode,
};
use crate::services::vnc::config::VncSessionRequest;
use crate::utils;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tokio::time::Instant;

#[test]
fn stall_detection_uses_short_probe_interval_without_spinning() {
    assert_eq!(
        stall_check_period(Duration::from_millis(250)),
        Duration::from_secs(1)
    );
    assert_eq!(
        stall_check_period(Duration::from_secs(3)),
        Duration::from_secs(3)
    );
    assert_eq!(
        stall_check_period(Duration::from_secs(90)),
        Duration::from_secs(5)
    );
}

#[test]
fn stall_detection_trips_only_after_timeout_budget() {
    let start = Instant::now();

    assert!(!is_session_stalled(
        start,
        start + Duration::from_secs(9),
        Duration::from_secs(10)
    ));
    assert!(is_session_stalled(
        start,
        start + Duration::from_secs(10),
        Duration::from_secs(10)
    ));
}

#[test]
fn stalled_message_mentions_timeout_seconds() {
    let runtime_error = stalled_runtime_error("sess-123", Duration::from_secs(45));
    assert_eq!(runtime_error.code, "VNC_RUNTIME_STALLED");
    assert_eq!(runtime_error.message_key, "desktop.error.vncRuntimeStalled");
    assert_eq!(runtime_error.args.get("timeoutSeconds"), Some(&"45".to_string()));
}

#[test]
fn target_fps_period_is_clamped_into_safe_range() {
    assert_eq!(frame_request_period(0), Duration::from_millis(1000));
    assert_eq!(frame_request_period(2), Duration::from_millis(500));
    assert_eq!(frame_request_period(120), Duration::from_millis(16));
}

#[test]
fn bandwidth_limiter_allows_unlimited_mode() {
    let mut limiter = BandwidthLimiter::new(DesktopBandwidthMode::Unlimited, 0, 30);
    assert!(limiter.can_request_frame());
    limiter.consume(10_000_000);
    assert!(limiter.can_request_frame());
}

#[test]
fn bandwidth_limiter_blocks_after_budget_is_consumed() {
    let mut limiter = BandwidthLimiter::new(DesktopBandwidthMode::Manual, 1, 30);
    assert!(limiter.can_request_frame());
    limiter.consume(10_000);
    assert!(!limiter.can_request_frame());
    limiter.configure(DesktopBandwidthMode::Manual, 4);
    assert!(limiter.can_request_frame());
}

#[test]
fn bandwidth_limiter_auto_mode_starts_with_safe_budget() {
    let mut limiter = BandwidthLimiter::new(DesktopBandwidthMode::Auto, 0, 30);
    assert!(limiter.can_request_frame());
    assert!(
        limiter.effective_limit_bytes_per_sec() >= u64::from(AUTO_BANDWIDTH_MIN_KIB_PER_SEC) * 1024
    );
}

#[test]
fn bandwidth_limiter_uses_target_fps_credit_in_manual_mode() {
    let mut limiter = BandwidthLimiter::new(DesktopBandwidthMode::Manual, 2048, 30);
    let credit = limiter.minimum_request_credit_for_test();

    assert!(credit < 128 * 1024);

    limiter.consume(
        limiter
            .effective_limit_bytes_per_sec()
            .saturating_sub(credit),
    );
    assert!(limiter.can_request_frame());
}

#[test]
fn bandwidth_limiter_uses_target_fps_credit_in_auto_mode() {
    let mut limiter = BandwidthLimiter::new(DesktopBandwidthMode::Auto, 0, 30);
    let credit = limiter.minimum_request_credit_for_test();

    assert!(credit < 128 * 1024);

    limiter.consume(
        limiter
            .effective_limit_bytes_per_sec()
            .saturating_sub(credit),
    );
    assert!(limiter.can_request_frame());
}

#[test]
fn proxy_authority_wraps_ipv6_targets() {
    assert_eq!(
        format_proxy_authority("2001:db8::25", 5901),
        "[2001:db8::25]:5901"
    );
    assert_eq!(
        format_proxy_authority("vnc.internal.example", 5900),
        "vnc.internal.example:5900"
    );
}

#[test]
fn connect_status_mentions_proxy_path() {
    let request = VncSessionRequest::from_options(VncConnectOptions {
        host: "10.0.0.8".to_string(),
        port: 5902,
        username: Some("operator".to_string()),
        password: None,
        auth_certificate_path: None,
        proxy: Some(DesktopProxyOptions {
            proxy_type: DesktopProxyType::Http,
            host: "127.0.0.1".to_string(),
            port: 8080,
            username: None,
            password: None,
        }),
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
        view_only: false,
        shared_session: true,
        preferred_encoding: VncPreferredEncoding::Auto,
        color_level: VncColorLevel::Full,
        compression_level: 6,
        quality_level: 6,
        cursor_mode: VncCursorMode::Remote,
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
    });

    assert_eq!(
        connect_status_message(&request),
        "Connecting to 10.0.0.8:5902 via http proxy 127.0.0.1:8080"
    );
    assert_eq!(route_label(&request), "http proxy 127.0.0.1:8080");
}

#[test]
fn socks5_reply_messages_cover_common_failures() {
    assert_eq!(
        socks5_reply_message(0x05),
        "connection refused by destination host"
    );
    assert_eq!(socks5_reply_message(0x08), "address type not supported");
}

#[test]
fn interactive_drag_state_tracks_recent_pressed_pointer() {
    let state = VncInteractionState::default();
    state.note_pointer_event(1);

    assert!(state.is_interactive_drag_active());

    state.note_pointer_event(0);
    assert!(!state.is_interactive_drag_active());
}

#[test]
fn deferred_recovery_waits_for_drag_window_to_clear() {
    let state = VncInteractionState::default();
    state.note_pointer_event(1);
    state.defer_recovery_frame();

    assert!(!state.take_deferred_recovery_frame_if_ready());

    state.last_pointer_buttons.store(0, Ordering::Relaxed);
    state.deferred_recovery_at_ms.store(
        utils::unix_timestamp_ms().saturating_sub(200),
        Ordering::Relaxed,
    );

    assert!(state.take_deferred_recovery_frame_if_ready());
}
