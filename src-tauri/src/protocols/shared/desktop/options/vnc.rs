use crate::types::ConnectionConfigNodeDto;

use super::common::{
    non_empty_secret, normalize_nat_mode, parse_endpoint_list, parse_transport_priority,
    DesktopDisplaySize, DEFAULT_DESKTOP_HEIGHT, DEFAULT_DESKTOP_WIDTH,
};
use super::proxy::{DesktopProxyOptions, DesktopProxyType};

#[derive(Debug, Clone)]
pub struct VncConnectOptions {
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub proxy: Option<DesktopProxyOptions>,
    pub display: DesktopDisplaySize,
    pub fullscreen: bool,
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
pub enum VncTlsMode {
    Auto,
    Off,
    Require,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncAuthMode {
    Auto,
    VncPassword,
    UserPass,
    None,
    Sso,
    Smartcard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VncEncryptionPolicy {
    ServerChoice,
    AlwaysMaximum,
    AlwaysOn,
    PreferOn,
    PreferOff,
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
            "vncpassword" => Self::VncPassword,
            "userpass" => Self::UserPass,
            "none" => Self::None,
            "sso" => Self::Sso,
            "smartcard" => Self::Smartcard,
            _ => Self::Auto,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::VncPassword => "vncPassword",
            Self::UserPass => "userPass",
            Self::None => "none",
            Self::Sso => "sso",
            Self::Smartcard => "smartcard",
        }
    }
}

impl VncEncryptionPolicy {
    pub fn from_config(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "alwaysmaximum" => Self::AlwaysMaximum,
            "alwayson" => Self::AlwaysOn,
            "preferon" => Self::PreferOn,
            "preferoff" => Self::PreferOff,
            _ => Self::ServerChoice,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::ServerChoice => "serverChoice",
            Self::AlwaysMaximum => "alwaysMaximum",
            Self::AlwaysOn => "alwaysOn",
            Self::PreferOn => "preferOn",
            Self::PreferOff => "preferOff",
        }
    }

    pub fn legacy_tls_mode(&self) -> VncTlsMode {
        match self {
            Self::AlwaysMaximum | Self::AlwaysOn => VncTlsMode::Require,
            Self::PreferOff => VncTlsMode::Off,
            Self::ServerChoice | Self::PreferOn => VncTlsMode::Auto,
        }
    }
}

impl VncConnectOptions {
    pub fn from_connection(config: &ConnectionConfigNodeDto) -> Self {
        let auth_mode = VncAuthMode::from_config(&config.vnc_auth_mode);
        let encryption_policy = VncEncryptionPolicy::from_config(&config.vnc_encryption_policy);
        let tls_mode = if config.vnc_tls_mode.trim().is_empty() {
            encryption_policy.legacy_tls_mode()
        } else {
            VncTlsMode::from_config(&config.vnc_tls_mode)
        };
        Self {
            host: config.host.clone(),
            port: config.port as u16,
            username: non_empty_secret(&config.username),
            password: non_empty_secret(&config.password),
            proxy: proxy_from_connection(config),
            display: DesktopDisplaySize::new(DEFAULT_DESKTOP_WIDTH, DEFAULT_DESKTOP_HEIGHT),
            fullscreen: config.vnc_fullscreen,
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
