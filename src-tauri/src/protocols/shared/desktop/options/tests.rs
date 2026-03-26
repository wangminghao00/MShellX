use crate::types::{ConnectionConfigNodeDto, ConnectionNodeKind, ConnectionProtocol, SshAuthMode};
use crate::protocols::shared::desktop::{DesktopBandwidthMode, DesktopPerformanceProfile};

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
    config.password = "   ".to_string();
    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.username, None);
    assert_eq!(options.password, None);
    assert_eq!(options.proxy, None);
    assert!(options.clipboard);
    assert!(options.shared_session);
    assert_eq!(options.preferred_encoding, VncPreferredEncoding::Auto);
    assert_eq!(options.color_level, VncColorLevel::Full);
    assert_eq!(options.cursor_mode, VncCursorMode::Remote);
    assert_eq!(options.auth_mode, VncAuthMode::Auto);
    assert_eq!(options.encryption_policy, VncEncryptionPolicy::ServerChoice);
    assert_eq!(options.tls_mode, VncTlsMode::Auto);
    assert_eq!(options.tls_server_name, None);
}

#[test]
fn vnc_options_auto_auth_does_not_forward_username() {
    let config = sample_config("1600x900");

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.auth_mode, VncAuthMode::Auto);
    assert_eq!(options.username, None);
}

#[test]
fn vnc_options_apply_vnc_specific_preferences() {
    let mut config = sample_config("1600x900");
    config.rdp_fullscreen = false;
    config.rdp_map_clipboard = false;
    config.vnc_view_only = true;
    config.vnc_shared_session = false;
    config.vnc_launch_window_mode = "maximized".to_string();
    config.vnc_map_clipboard = true;
    config.vnc_preferred_encoding = "zrle".to_string();
    config.vnc_color_level = "medium".to_string();
    config.vnc_compression_level = 12;
    config.vnc_quality_level = -2;
    config.vnc_cursor_mode = "local".to_string();
    config.vnc_tls_server_name = "vnc.internal.example".to_string();
    config.vnc_auth_mode = "userPass".to_string();
    config.vnc_security_policy = "requireEncrypted".to_string();
    config.vnc_session_preset = "qhd60".to_string();
    config.vnc_target_fps = 45;
    config.vnc_bandwidth_mode = "manual".to_string();
    config.vnc_bandwidth_limit_kib = 2048;
    config.proxy_type = "socks5".to_string();
    config.proxy_host = "127.0.0.2".to_string();
    config.proxy_port = 1081;
    config.proxy_username = "proxy-user".to_string();
    config.proxy_password = "proxy-pass".to_string();

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.username.as_deref(), Some("admin"));
    assert!(options.view_only);
    assert!(!options.shared_session);
    assert_eq!(options.launch_window_mode, VncLaunchWindowMode::Maximized);
    assert!(options.clipboard);
    assert_eq!(options.session_preset, DesktopPerformanceProfile::Qhd60);
    assert_eq!(options.target_fps, 45);
    assert_eq!(options.bandwidth_mode, DesktopBandwidthMode::Manual);
    assert_eq!(options.bandwidth_limit_kib, 2048);
    assert_eq!(options.preferred_encoding, VncPreferredEncoding::Zrle);
    assert_eq!(options.color_level, VncColorLevel::Medium);
    assert_eq!(options.compression_level, 9);
    assert_eq!(options.quality_level, 0);
    assert_eq!(options.cursor_mode, VncCursorMode::Local);
    assert_eq!(options.auth_mode, VncAuthMode::UserPass);
    assert_eq!(
        options.encryption_policy,
        VncEncryptionPolicy::RequireEncrypted
    );
    assert_eq!(options.tls_mode, VncTlsMode::Require);
    assert_eq!(
        options.tls_server_name.as_deref(),
        Some("vnc.internal.example")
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
fn vnc_options_default_to_server_choice_when_policy_is_missing() {
    let mut config = sample_config("1600x900");
    config.vnc_security_policy.clear();

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(options.encryption_policy, VncEncryptionPolicy::ServerChoice);
    assert_eq!(options.tls_mode, VncTlsMode::Auto);
}

#[test]
fn vnc_options_normalize_transport_policy_fields() {
    let mut config = sample_config("1600x900");
    config.transport_priority = "relay,quic,tcp,invalid,relay".to_string();
    config.quic_enabled = true;
    config.nat_mode = "stun-turn".to_string();
    config.stun_servers = "stun:stun1.example.com, stun:stun2.example.com".to_string();
    config.turn_servers = "turn:turn.example.com".to_string();
    config.relay_endpoint = "relay://127.0.0.1:19090".to_string();
    config.relay_token = "token-1".to_string();

    let options = VncConnectOptions::from_connection(&config);

    assert_eq!(
        options.transport_priority,
        vec!["relay".to_string(), "quic".to_string(), "tcp".to_string()]
    );
    assert!(options.quic_enabled);
    assert_eq!(options.nat_mode, "stun-turn");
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
        vnc_labels: Vec::new(),
        vnc_auth_mode: "auto".to_string(),
        vnc_security_policy: "serverChoice".to_string(),
        vnc_launch_window_mode: "normal".to_string(),
        vnc_scaling_mode: "fit".to_string(),
        vnc_scale_percent: 125,
        vnc_preserve_aspect_ratio: true,
        vnc_key_passthrough: true,
        vnc_cursor_mode: "remote".to_string(),
        vnc_session_preset: "wanBalanced".to_string(),
        vnc_target_fps: 30,
        vnc_bandwidth_mode: "auto".to_string(),
        vnc_bandwidth_limit_kib: 0,
        vnc_preferred_encoding: "auto".to_string(),
        vnc_color_level: "full".to_string(),
        vnc_compression_level: 6,
        vnc_quality_level: 6,
        vnc_view_only: false,
        vnc_shared_session: true,
        vnc_map_clipboard: true,
        vnc_tls_server_name: String::new(),
        transport_priority: "tcp,quic,relay".to_string(),
        quic_enabled: false,
        nat_mode: "off".to_string(),
        stun_servers: String::new(),
        turn_servers: String::new(),
        relay_endpoint: String::new(),
        relay_token: String::new(),
    }
}
