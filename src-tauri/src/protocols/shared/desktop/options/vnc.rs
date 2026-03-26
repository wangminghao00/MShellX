use crate::types::ConnectionConfigNodeDto;

use super::common::{
    non_empty_secret, normalize_nat_mode, parse_endpoint_list, parse_transport_priority,
    DesktopDisplaySize, DEFAULT_DESKTOP_HEIGHT, DEFAULT_DESKTOP_WIDTH,
};
use super::proxy::{DesktopProxyOptions, DesktopProxyType};
use crate::protocols::shared::desktop::{DesktopBandwidthMode, DesktopPerformanceProfile};

#[derive(Debug, Clone)]
pub struct VncConnectOptions {
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub proxy: Option<DesktopProxyOptions>,
    pub display: DesktopDisplaySize,
    pub launch_window_mode: VncLaunchWindowMode,
    pub scaling_mode: VncScalingMode,
    pub scale_percent: u16,
    pub preserve_aspect_ratio: bool,
    pub key_passthrough: bool,
    pub session_preset: DesktopPerformanceProfile,
    pub target_fps: u16,
    pub bandwidth_mode: DesktopBandwidthMode,
    pub bandwidth_limit_kib: u32,
    pub clipboard: bool,
    pub view_only: bool,
    pub shared_session: bool,
    pub preferred_encoding: VncPreferredEncoding,
    pub color_level: VncColorLevel,
    pub compression_level: u8,
    pub quality_level: u8,
    pub cursor_mode: VncCursorMode,
    pub auth_mode: VncAuthMode,
    pub encryption_policy: VncEncryptionPolicy,
    pub tls_mode: VncTlsMode,
    pub tls_server_name: Option<String>,
    pub transport_priority: Vec<String>,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: Vec<String>,
    pub turn_servers: Vec<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncPreferredEncoding {
    Auto,
    Tight,
    Zrle,
    Hextile,
    Raw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncColorLevel {
    Full,
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncCursorMode {
    Remote,
    Local,
    Dot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncLaunchWindowMode {
    Normal,
    Maximized,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncScalingMode {
    Fit,
    Fill,
    Actual,
    Custom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncTlsMode {
    Auto,
    Off,
    Require,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncAuthMode {
    Auto,
    None,
    VncPassword,
    UserPass,
    RealVncRa2,
    RealVncRa2ne,
    UltraMsLogonIi,
    AppleArd,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncEncryptionPolicy {
    ServerChoice,
    PreferEncrypted,
    RequireEncrypted,
    RequireX509,
    PreferUnencrypted,
}

impl VncPreferredEncoding {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "tight" => Self::Tight,
            "zrle" => Self::Zrle,
            "hextile" => Self::Hextile,
            "raw" => Self::Raw,
            _ => Self::Auto,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Tight => "tight",
            Self::Zrle => "zrle",
            Self::Hextile => "hextile",
            Self::Raw => "raw",
        }
    }
}

impl VncColorLevel {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "high" => Self::High,
            "medium" => Self::Medium,
            "low" => Self::Low,
            _ => Self::Full,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::High => "high",
            Self::Medium => "medium",
            Self::Low => "low",
        }
    }
}

impl VncCursorMode {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "local" => Self::Local,
            "dot" => Self::Dot,
            _ => Self::Remote,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Remote => "remote",
            Self::Local => "local",
            Self::Dot => "dot",
        }
    }
}

impl VncLaunchWindowMode {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "maximized" => Self::Maximized,
            _ => Self::Normal,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::Maximized => "maximized",
        }
    }
}

impl VncScalingMode {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "fill" => Self::Fill,
            "actual" => Self::Actual,
            "custom" => Self::Custom,
            _ => Self::Fit,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Fit => "fit",
            Self::Fill => "fill",
            Self::Actual => "actual",
            Self::Custom => "custom",
        }
    }
}

impl VncTlsMode {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "off" => Self::Off,
            "require" => Self::Require,
            _ => Self::Auto,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Off => "off",
            Self::Require => "require",
        }
    }
}

impl VncAuthMode {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "none" => Self::None,
            "vncpassword" => Self::VncPassword,
            "userpass" => Self::UserPass,
            "realvncra2" => Self::RealVncRa2,
            "realvncra2ne" => Self::RealVncRa2ne,
            "ultramslogonii" => Self::UltraMsLogonIi,
            "appleard" => Self::AppleArd,
            _ => Self::Auto,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::None => "none",
            Self::VncPassword => "vncPassword",
            Self::UserPass => "userPass",
            Self::RealVncRa2 => "realvncRa2",
            Self::RealVncRa2ne => "realvncRa2ne",
            Self::UltraMsLogonIi => "ultraMsLogonII",
            Self::AppleArd => "appleArd",
        }
    }
}

impl VncEncryptionPolicy {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "preferencrypted" => Self::PreferEncrypted,
            "requireencrypted" => Self::RequireEncrypted,
            "requirex509" => Self::RequireX509,
            "preferunencrypted" => Self::PreferUnencrypted,
            _ => Self::ServerChoice,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::ServerChoice => "serverChoice",
            Self::PreferEncrypted => "preferEncrypted",
            Self::RequireEncrypted => "requireEncrypted",
            Self::RequireX509 => "requireX509",
            Self::PreferUnencrypted => "preferUnencrypted",
        }
    }

    pub fn legacy_tls_mode(&self) -> VncTlsMode {
        match self {
            Self::RequireEncrypted | Self::RequireX509 => VncTlsMode::Require,
            Self::PreferUnencrypted => VncTlsMode::Off,
            Self::ServerChoice | Self::PreferEncrypted => VncTlsMode::Auto,
        }
    }
}

impl VncConnectOptions {
    pub fn from_connection(config: &ConnectionConfigNodeDto) -> Self {
        let auth_mode = VncAuthMode::from_config(&config.vnc_auth_mode);
        let encryption_policy = VncEncryptionPolicy::from_config(&config.vnc_security_policy);
        let tls_mode = encryption_policy.legacy_tls_mode();
        Self {
            host: config.host.clone(),
            port: config.port as u16,
            username: username_for_vnc_auth_mode(auth_mode, &config.username),
            password: non_empty_secret(&config.password),
            proxy: proxy_from_connection(config),
            display: DesktopDisplaySize::new(DEFAULT_DESKTOP_WIDTH, DEFAULT_DESKTOP_HEIGHT),
            launch_window_mode: VncLaunchWindowMode::from_config(&config.vnc_launch_window_mode),
            scaling_mode: VncScalingMode::from_config(&config.vnc_scaling_mode),
            scale_percent: config.vnc_scale_percent.clamp(25, 300) as u16,
            preserve_aspect_ratio: config.vnc_preserve_aspect_ratio,
            key_passthrough: config.vnc_key_passthrough,
            session_preset: session_preset_from_config(&config.vnc_session_preset),
            target_fps: config.vnc_target_fps.clamp(1, 60) as u16,
            bandwidth_mode: bandwidth_mode_from_config(&config.vnc_bandwidth_mode),
            bandwidth_limit_kib: config.vnc_bandwidth_limit_kib.max(0) as u32,
            clipboard: config.vnc_map_clipboard,
            view_only: config.vnc_view_only,
            shared_session: config.vnc_shared_session,
            preferred_encoding: VncPreferredEncoding::from_config(&config.vnc_preferred_encoding),
            color_level: VncColorLevel::from_config(&config.vnc_color_level),
            compression_level: config.vnc_compression_level.clamp(0, 9) as u8,
            quality_level: config.vnc_quality_level.clamp(0, 9) as u8,
            cursor_mode: VncCursorMode::from_config(&config.vnc_cursor_mode),
            auth_mode,
            encryption_policy,
            tls_mode,
            tls_server_name: non_empty_secret(&config.vnc_tls_server_name),
            transport_priority: parse_transport_priority(&config.transport_priority),
            quic_enabled: config.quic_enabled,
            nat_mode: normalize_nat_mode(&config.nat_mode),
            stun_servers: parse_endpoint_list(&config.stun_servers),
            turn_servers: parse_endpoint_list(&config.turn_servers),
            relay_endpoint: non_empty_secret(&config.relay_endpoint),
            relay_token: non_empty_secret(&config.relay_token),
        }
    }
}

fn proxy_from_connection(config: &ConnectionConfigNodeDto) -> Option<DesktopProxyOptions> {
    let proxy_type = DesktopProxyType::from_config(&config.proxy_type)?;
    let host = config.proxy_host.trim();
    if host.is_empty() {
        return None;
    }
    Some(DesktopProxyOptions {
        proxy_type,
        host: host.to_string(),
        port: config.proxy_port as u16,
        username: non_empty_secret(&config.proxy_username),
        password: non_empty_secret(&config.proxy_password),
    })
}

fn bandwidth_mode_from_config(value: &str) -> DesktopBandwidthMode {
    match value.trim().to_ascii_lowercase().as_str() {
        "manual" => DesktopBandwidthMode::Manual,
        "unlimited" => DesktopBandwidthMode::Unlimited,
        _ => DesktopBandwidthMode::Auto,
    }
}

fn username_for_vnc_auth_mode(auth_mode: VncAuthMode, username: &str) -> Option<String> {
    match auth_mode {
        VncAuthMode::UserPass
        | VncAuthMode::RealVncRa2
        | VncAuthMode::RealVncRa2ne
        | VncAuthMode::UltraMsLogonIi
        | VncAuthMode::AppleArd => non_empty_secret(username),
        VncAuthMode::Auto | VncAuthMode::None | VncAuthMode::VncPassword => None,
    }
}

fn session_preset_from_config(value: &str) -> DesktopPerformanceProfile {
    match value.trim().to_ascii_lowercase().as_str() {
        "lan1080p60" => DesktopPerformanceProfile::Lan1080p60,
        "qhd60" => DesktopPerformanceProfile::Qhd60,
        _ => DesktopPerformanceProfile::WanBalanced,
    }
}
