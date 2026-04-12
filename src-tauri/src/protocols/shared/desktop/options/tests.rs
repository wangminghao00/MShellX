use crate::protocols::shared::desktop::{DesktopBandwidthMode, DesktopPerformanceProfile};
use crate::types::{
    create_default_vnc_config, ConnectionConfigNodeDto, ConnectionNodeKind, ConnectionProtocol,
    SshAuthMode,
};

use super::*;

#[test]
fn rdp_options_apply_defaults_for_invalid_resolution() {
    let config = sample_config("not-a-resolution");
    let options = RdpConnectOptions::from_connection(&config);

    assert_eq!(
        options.display,
        DesktopDisplaySize::new(DEFAULT_DESKTOP_WIDTH, DEFAULT_DESKTOP_HEIGHT)
    );
}

#[test]
fn vnc_options_trim_empty_password_to_none() {
    let mut config = sample_config("1600x900");
    config
        .vnc
        .params
        .insert("Password".to_string(), serde_json::json!("   "));
    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.display, DesktopDisplaySize::new(1440, 864));
    assert_eq!(options.username, None);
    assert_eq!(options.password, None);
    assert_eq!(options.proxy, None);
    assert!(options.clipboard);
    assert!(options.shared_session);
    assert_eq!(options.preferred_encoding, VncPreferredEncoding::Auto);
    assert_eq!(options.color_level, VncColorLevel::High);
    assert_eq!(options.cursor_mode, VncCursorMode::Local);
    assert_eq!(options.auth_mode, VncAuthMode::Auto);
    assert_eq!(options.encryption_policy, VncEncryptionPolicy::ServerChoice);
    assert_eq!(options.tls_mode, VncTlsMode::Auto);
    assert_eq!(options.tls_server_name, None);
}

#[test]
fn vnc_options_auto_auth_does_not_forward_username() {
    let config = sample_config("1600x900");

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.display, DesktopDisplaySize::new(1440, 864));
    assert_eq!(options.auth_mode, VncAuthMode::Auto);
    assert_eq!(options.username, None);
}

#[test]
fn vnc_options_inherit_strict_remote_identity_from_profile_security_policy() {
    let mut config = sample_config("1600x900");
    config.ssh_strict_host_key = true;

    let options = VncConnectOptions::from_connection(&config);

    assert!(options.strict_remote_identity);
}

#[test]
fn vnc_options_apply_vnc_specific_preferences() {
    let mut config = sample_config("1600x900");
    config.rdp_fullscreen = false;
    config.rdp_map_clipboard = false;
    config
        .vnc
        .params
        .insert("SendPointerEvents".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("SendKeyEvents".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("Shared".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("FullScreen".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("PreferredEncoding".to_string(), serde_json::json!("ZRLE"));
    config
        .vnc
        .params
        .insert("ColorLevel".to_string(), serde_json::json!("rgb332"));
    config
        .vnc
        .params
        .insert("UseLocalCursor".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("Password".to_string(), serde_json::json!("secret"));
    config
        .vnc
        .params
        .insert("UserName".to_string(), serde_json::json!("admin"));
    config
        .vnc
        .params
        .insert("Encryption".to_string(), serde_json::json!("AlwaysOn"));
    config
        .vnc
        .params
        .insert("Quality".to_string(), serde_json::json!("BestQuality"));
    config
        .vnc
        .params
        .insert("AcceptBell".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("ClientCutText".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("ServerCutText".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("SendInitialClipboard".to_string(), serde_json::json!(true));
    config.vnc.params.insert(
        "ServerClipboardGraceTime".to_string(),
        serde_json::json!(2500),
    );
    config
        .vnc
        .params
        .insert("AutoReconnect".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("DynamicResolution".to_string(), serde_json::json!(true));
    config.vnc.params.insert(
        "FullScreenChangeResolution".to_string(),
        serde_json::json!(true),
    );
    config
        .vnc
        .params
        .insert("HideCloseAlert".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("PasswordStoreOffer".to_string(), serde_json::json!(false));
    config
        .vnc
        .params
        .insert("EnableToolbar".to_string(), serde_json::json!(false));
    config.vnc.params.insert(
        "SessionRecordAllowUserControl".to_string(),
        serde_json::json!(false),
    );
    config.vnc.params.insert(
        "ChangeServerDefaultPrinter".to_string(),
        serde_json::json!(false),
    );
    config
        .vnc
        .params
        .insert("ScalePrintOutput".to_string(), serde_json::json!(false));
    config.vnc.params.insert(
        "SessionRecordAllSessions".to_string(),
        serde_json::json!(true),
    );
    config.vnc.params.insert(
        "SessionRecordEncodingFrameRate".to_string(),
        serde_json::json!(24),
    );
    config.vnc.params.insert(
        "SessionRecordStorageFolder".to_string(),
        serde_json::json!("captures"),
    );
    config
        .vnc
        .params
        .insert("FetchDir".to_string(), serde_json::json!("downloads"));
    config
        .vnc
        .params
        .insert("Monitor".to_string(), serde_json::json!("2"));
    config
        .vnc
        .params
        .insert("UseAllMonitors".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("FullScreenMonitors".to_string(), serde_json::json!("1,2"));
    config.vnc.params.insert(
        "ScalingMonitors".to_string(),
        serde_json::json!("left,right"),
    );
    config
        .vnc
        .params
        .insert("AllowCloudRelay".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("EnableUdpRfb".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("KeepAliveInterval".to_string(), serde_json::json!(45));
    config.vnc.params.insert(
        "KeepAliveResponseTimeout".to_string(),
        serde_json::json!(12),
    );
    config.vnc.params.insert(
        "AuthCertificate".to_string(),
        serde_json::json!("custom-ca.pem"),
    );
    config
        .vnc
        .params
        .insert("DesktopSize".to_string(), serde_json::json!("1920x1152"));
    config.proxy_type = "socks5".to_string();
    config.proxy_host = "127.0.0.2".to_string();
    config.proxy_port = 1081;
    config.proxy_username = "proxy-user".to_string();
    config.proxy_password = "proxy-pass".to_string();

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.display, DesktopDisplaySize::new(1920, 1152));
    assert_eq!(options.username.as_deref(), Some("admin"));
    assert!(options.view_only);
    assert!(!options.shared_session);
    assert_eq!(options.launch_window_mode, VncLaunchWindowMode::Maximized);
    assert!(options.clipboard);
    assert_eq!(options.session_preset, DesktopPerformanceProfile::Qhd60);
    assert_eq!(options.target_fps, 60);
    assert_eq!(options.bandwidth_mode, DesktopBandwidthMode::Unlimited);
    assert_eq!(options.bandwidth_limit_kib, 0);
    assert_eq!(options.preferred_encoding, VncPreferredEncoding::Zrle);
    assert_eq!(options.color_level, VncColorLevel::Medium);
    assert_eq!(options.compression_level, 8);
    assert_eq!(options.quality_level, 9);
    assert_eq!(options.cursor_mode, VncCursorMode::Local);
    assert_eq!(options.auth_mode, VncAuthMode::UserPass);
    assert_eq!(
        options.encryption_policy,
        VncEncryptionPolicy::RequireEncrypted
    );
    assert_eq!(options.tls_mode, VncTlsMode::Require);
    assert_eq!(options.tls_server_name.as_deref(), None);
    assert!(!options.accept_bell);
    assert!(!options.allow_client_clipboard);
    assert!(options.allow_server_clipboard);
    assert!(options.send_initial_clipboard);
    assert_eq!(options.server_clipboard_grace_time_ms, 2500);
    assert!(!options.auto_reconnect);
    assert_eq!(options.keep_alive_interval_secs, 45);
    assert_eq!(options.keep_alive_response_timeout_secs, 12);
    assert!(options.dynamic_resolution);
    assert!(options.full_screen_change_resolution);
    assert!(options.hide_close_alert);
    assert!(!options.password_store_offer);
    assert!(!options.enable_toolbar);
    assert!(!options.session_record_allow_user_control);
    assert!(!options.change_server_default_printer);
    assert!(!options.scale_print_output);
    assert!(options.session_record_all_sessions);
    assert_eq!(options.session_record_encoding_frame_rate, 24);
    assert_eq!(
        options.session_record_storage_folder.as_deref(),
        Some("captures")
    );
    assert_eq!(options.fetch_dir.as_deref(), Some("downloads"));
    assert_eq!(
        options.auth_certificate_path.as_deref(),
        Some("custom-ca.pem")
    );
    assert_eq!(options.monitor.as_deref(), Some("2"));
    assert!(options.use_all_monitors);
    assert_eq!(
        options.full_screen_monitors,
        vec!["1".to_string(), "2".to_string()]
    );
    assert_eq!(
        options.scaling_monitors,
        vec!["left".to_string(), "right".to_string()]
    );
    assert_eq!(
        options.proxy,
        Some(DesktopProxyOptions {
            proxy_type: DesktopProxyType::Socks5,
            host: "127.0.0.2".to_string(),
            port: 1081,
            username: Some("proxy-user".to_string()),
            password: Some("proxy-pass".to_string()),
        })
    );
}

#[test]
fn vnc_options_fall_back_to_default_display_size_when_desktop_size_is_invalid() {
    let mut config = sample_config("1600x900");
    config
        .vnc
        .params
        .insert("DesktopSize".to_string(), serde_json::json!("bad-size"));

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.display, DesktopDisplaySize::new(1440, 864));
}

#[test]
fn explicit_vnc_encoding_and_color_survive_into_resolved_launch_params() {
    let mut config = sample_config("1600x900");
    config
        .vnc
        .params
        .insert("PreferredEncoding".to_string(), serde_json::json!("raw"));
    config
        .vnc
        .params
        .insert("ColorLevel".to_string(), serde_json::json!("rgb222"));
    config
        .vnc
        .params
        .insert("Quality".to_string(), serde_json::json!("BestSpeed"));

    let options = VncConnectOptions::from_connection(&config);
    let resolved = options.resolved_params();

    assert_eq!(
        resolved.get("preferredEncoding"),
        Some(&serde_json::json!("raw"))
    );
    assert_eq!(
        resolved.get("colorLevel"),
        Some(&serde_json::json!("rgb222"))
    );
    assert_eq!(
        resolved.get("requestedPixelFormat"),
        Some(&serde_json::json!("rgb222"))
    );
}

#[test]
fn vnc_options_support_proxy_auto_config_when_explicit_proxy_is_not_set() {
    let mut config = sample_config("1600x900");
    config.proxy_type = "none".to_string();
    config.proxy_host.clear();
    config.vnc.params.insert(
        "ProxyAutoConfig".to_string(),
        serde_json::json!("socks5://proxy-user:proxy-pass@127.0.0.4:1085"),
    );

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(
        options.proxy,
        Some(DesktopProxyOptions {
            proxy_type: DesktopProxyType::Socks5,
            host: "127.0.0.4".to_string(),
            port: 1085,
            username: Some("proxy-user".to_string()),
            password: Some("proxy-pass".to_string()),
        })
    );
}

#[test]
fn vnc_options_default_to_server_choice_when_policy_is_missing() {
    let mut config = sample_config("1600x900");
    config
        .vnc
        .params
        .insert("Encryption".to_string(), serde_json::json!("Server"));

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.encryption_policy, VncEncryptionPolicy::ServerChoice);
    assert_eq!(options.tls_mode, VncTlsMode::Auto);
}

#[test]
fn vnc_options_normalize_transport_policy_fields() {
    let mut config = sample_config("1600x900");
    config
        .vnc
        .params
        .insert("AllowCloudRelay".to_string(), serde_json::json!(true));
    config
        .vnc
        .params
        .insert("EnableUdpRfb".to_string(), serde_json::json!(true));
    config.stun_servers = "stun:stun1.example.com, stun:stun2.example.com".to_string();
    config.turn_servers = "turn:turn.example.com".to_string();
    config.relay_endpoint = "relay://127.0.0.1:19090".to_string();
    config.relay_token = "token-1".to_string();

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(
        options.transport_priority,
        vec!["tcp".to_string(), "quic".to_string(), "relay".to_string()]
    );
    assert!(options.quic_enabled);
    assert_eq!(options.nat_mode, "relay");
    assert_eq!(options.stun_servers.len(), 2);
    assert_eq!(options.turn_servers.len(), 1);
    assert_eq!(
        options.relay_endpoint.as_deref(),
        Some("relay://127.0.0.1:19090")
    );
    assert_eq!(options.relay_token.as_deref(), Some("token-1"));
}

#[test]
fn rdp_options_normalize_nat_mode_defaults_to_off() {
    let mut config = sample_config("1600x900");
    config.nat_mode = "unknown".to_string();

    let options = RdpConnectOptions::from_connection(&config);

    assert_eq!(options.nat_mode, "off");
}

#[test]
fn rdp_options_parse_backup_targets_with_default_and_explicit_ports() {
    let mut config = sample_config("1600x900");
    config.port = 3390;
    config.rdp_backup_targets = "10.0.0.21, 10.0.0.22:3391, [2001:db8::5]:3392".to_string();

    let options = RdpConnectOptions::from_connection(&config);

    assert_eq!(options.backup_targets.len(), 3);
    assert_eq!(options.backup_targets[0].host, "10.0.0.21");
    assert_eq!(options.backup_targets[0].port, 3390);
    assert_eq!(options.backup_targets[1].host, "10.0.0.22");
    assert_eq!(options.backup_targets[1].port, 3391);
    assert_eq!(options.backup_targets[2].host, "2001:db8::5");
    assert_eq!(options.backup_targets[2].port, 3392);
}

fn sample_config(rdp_resolution: &str) -> ConnectionConfigNodeDto {
    ConnectionConfigNodeDto {
        id: "conn-1".to_string(),
        kind: ConnectionNodeKind::Config,
        parent_id: None,
        name: "desktop".to_string(),
        created_at: 0,
        updated_at: 0,
        protocol: ConnectionProtocol::Rdp,
        host: "127.0.0.1".to_string(),
        port: 3389,
        remark: String::new(),
        username: "admin".to_string(),
        password: "secret".to_string(),
        private_key: String::new(),
        private_key_passphrase: String::new(),
        terminal_encoding: "utf-8".to_string(),
        terminal_type: "xterm-256color".to_string(),
        startup_command: String::new(),
        proxy_type: String::new(),
        proxy_host: String::new(),
        proxy_port: 0,
        proxy_username: String::new(),
        proxy_password: String::new(),
        retry_max_attempts: 3,
        retry_backoff_base_ms: 500,
        retry_backoff_max_ms: 5000,
        retry_jitter_ratio: 0.15,
        route_probe_timeout_ms: 2000,
        route_health_window_ms: 15000,
        tunnel_enabled: false,
        tunnel_host: String::new(),
        tunnel_port: 0,
        rdp_resolution: rdp_resolution.to_string(),
        rdp_fullscreen: true,
        rdp_map_clipboard: true,
        rdp_local_drives: true,
        rdp_smart_acceleration: true,
        ssh_auth_mode: SshAuthMode::Password,
        ssh_agent_forward: false,
        ssh_compression: false,
        ssh_strict_host_key: true,
        ssh_x11_forward: false,
        ssh_keepalive_seconds: 30,
        mosh_ssh_port: 22,
        mosh_predict_mode: "adaptive".to_string(),
        mosh_server_command: String::new(),
        mosh_udp_port_range: String::new(),
        legacy_login_mode: crate::types::LegacyLoginMode::Interactive,
        serial_data_bits: 8,
        serial_stop_bits: "1".to_string(),
        serial_parity: "none".to_string(),
        serial_flow_control: "none".to_string(),
        serial_local_echo: false,
        serial_rts_on_connect: true,
        serial_dtr_on_connect: true,
        rdp_domain: String::new(),
        rdp_color_depth: "32".to_string(),
        rdp_audio_mode: "redirect".to_string(),
        rdp_admin_mode: false,
        rdp_dynamic_resize: true,
        rdp_printer_redirect: false,
        rdp_target_fps: 30,
        rdp_backup_targets: String::new(),
        rdp_auto_reconnect: true,
        rdp_connect_timeout_ms: 8000,
        rdp_health_check_ms: 5000,
        rdp_legacy_security_enabled: false,
        rdp_tls_validation: "systemOrTrustStore".to_string(),
        vnc: create_default_vnc_config(),
        transport_priority: "tcp".to_string(),
        quic_enabled: false,
        nat_mode: "off".to_string(),
        stun_servers: String::new(),
        turn_servers: String::new(),
        relay_endpoint: String::new(),
        relay_token: String::new(),
    }
}
