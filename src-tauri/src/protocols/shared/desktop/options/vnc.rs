use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::types::ConnectionConfigNodeDto;

use super::common::{
    non_empty_secret, normalize_nat_mode, parse_endpoint_list, DesktopDisplaySize,
};
use super::proxy::{DesktopProxyOptions, DesktopProxyType};
use crate::protocols::shared::desktop::{DesktopBandwidthMode, DesktopPerformanceProfile};

const DEFAULT_VNC_DESKTOP_WIDTH: u16 = 1440;
const DEFAULT_VNC_DESKTOP_HEIGHT: u16 = 864;

#[derive(Debug, Clone)]
pub struct VncConnectOptions {
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub auth_certificate_path: Option<String>,
    pub proxy: Option<DesktopProxyOptions>,
    pub display: DesktopDisplaySize,
    pub launch_window_mode: VncLaunchWindowMode,
    pub full_screen_change_resolution: bool,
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
    pub single_sign_on: bool,
    pub transport_priority: Vec<String>,
    pub quic_enabled: bool,
    pub nat_mode: String,
    pub stun_servers: Vec<String>,
    pub turn_servers: Vec<String>,
    pub relay_endpoint: Option<String>,
    pub relay_token: Option<String>,
    pub accept_bell: bool,
    pub allow_client_clipboard: bool,
    pub allow_server_clipboard: bool,
    pub send_initial_clipboard: bool,
    pub server_clipboard_grace_time_ms: u64,
    pub auto_reconnect: bool,
    pub keep_alive_interval_secs: u64,
    pub keep_alive_response_timeout_secs: u64,
    pub dynamic_resolution: bool,
    pub hide_close_alert: bool,
    pub password_store_offer: bool,
    pub enable_toolbar: bool,
    pub enable_chat: bool,
    pub enable_remote_printing: bool,
    pub change_server_default_printer: bool,
    pub scale_print_output: bool,
    pub share_files: bool,
    pub use_legacy_file_transfer: bool,
    pub session_record_allow_user_control: bool,
    pub session_record_all_sessions: bool,
    pub session_record_encoding_frame_rate: u16,
    pub session_record_storage_folder: Option<String>,
    pub fetch_dir: Option<String>,
    pub monitor: Option<String>,
    pub use_all_monitors: bool,
    pub full_screen_monitors: Vec<String>,
    pub scaling_monitors: Vec<String>,
    pub effective_params: BTreeMap<String, Value>,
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
            "zrle" | "zrle2" => Self::Zrle,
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
            "rgb565" => Self::High,
            "rgb332" => Self::Medium,
            "rgb222" => Self::Low,
            _ => Self::Full,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Full => "full",
            Self::High => "rgb565",
            Self::Medium => "rgb332",
            Self::Low => "rgb222",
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
            "alwayson" | "requireencrypted" => Self::RequireEncrypted,
            "preferon" | "preferencrypted" => Self::PreferEncrypted,
            "alwaysoff" | "preferunencrypted" => Self::PreferUnencrypted,
            "preferoff" => Self::PreferUnencrypted,
            "requirex509" => Self::RequireX509,
            "x509" => Self::RequireX509,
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
        let params = &config.vnc.params;
        let scaling = vnc_param_str(params, "Scaling");
        let quality = vnc_param_str(params, "Quality");
        let auth_mode = auth_mode_from_params(params);
        let encryption_policy =
            VncEncryptionPolicy::from_config(vnc_param_str(params, "Encryption"));
        let tls_mode = encryption_policy.legacy_tls_mode();
        let single_sign_on = vnc_param_bool(params, "SingleSignOn");
        let (target_fps, bandwidth_mode, bandwidth_limit_kib, session_preset) =
            performance_from_quality(quality);
        let full_screen = vnc_param_bool(params, "FullScreen");
        Self {
            host: config.host.clone(),
            port: config.port as u16,
            username: username_for_vnc_auth_mode(
                auth_mode,
                vnc_param_str(params, "UserName"),
                single_sign_on,
            ),
            password: non_empty_secret(vnc_param_str(params, "Password")),
            auth_certificate_path: normalize_auth_certificate_path(vnc_param_str(
                params,
                "AuthCertificate",
            )),
            proxy: proxy_from_connection(config, params),
            display: parse_vnc_display_size(vnc_param_str(params, "DesktopSize")),
            launch_window_mode: if full_screen {
                VncLaunchWindowMode::Maximized
            } else {
                VncLaunchWindowMode::Normal
            },
            full_screen_change_resolution: vnc_param_bool(params, "FullScreenChangeResolution"),
            scaling_mode: scaling_mode_from_param(scaling),
            scale_percent: 100,
            preserve_aspect_ratio: scaling.eq_ignore_ascii_case("FitAutoAspect"),
            key_passthrough: vnc_param_bool(params, "SendSpecialKeys"),
            session_preset,
            target_fps,
            bandwidth_mode,
            bandwidth_limit_kib,
            clipboard: vnc_param_bool(params, "ClientCutText")
                || vnc_param_bool(params, "ServerCutText"),
            view_only: !vnc_param_bool(params, "SendPointerEvents")
                && !vnc_param_bool(params, "SendKeyEvents"),
            shared_session: vnc_param_bool(params, "Shared"),
            preferred_encoding: VncPreferredEncoding::from_config(vnc_param_str(
                params,
                "PreferredEncoding",
            )),
            color_level: VncColorLevel::from_config(vnc_param_str(params, "ColorLevel")),
            compression_level: compression_level_from_quality(quality),
            quality_level: quality_level_from_quality(quality),
            cursor_mode: cursor_mode_from_params(params),
            auth_mode,
            encryption_policy,
            tls_mode,
            tls_server_name: None,
            single_sign_on,
            transport_priority: transport_priority_from_params(params),
            quic_enabled: vnc_param_bool(params, "EnableUdpRfb"),
            nat_mode: if vnc_param_bool(params, "AllowCloudRelay") {
                "relay".to_string()
            } else {
                normalize_nat_mode(&config.nat_mode)
            },
            stun_servers: parse_endpoint_list(&config.stun_servers),
            turn_servers: parse_endpoint_list(&config.turn_servers),
            relay_endpoint: if vnc_param_bool(params, "AllowCloudRelay") {
                non_empty_secret(&config.relay_endpoint)
            } else {
                None
            },
            relay_token: if vnc_param_bool(params, "AllowCloudRelay") {
                non_empty_secret(&config.relay_token)
            } else {
                None
            },
            accept_bell: vnc_param_bool(params, "AcceptBell"),
            allow_client_clipboard: vnc_param_bool(params, "ClientCutText"),
            allow_server_clipboard: vnc_param_bool(params, "ServerCutText"),
            send_initial_clipboard: vnc_param_bool(params, "SendInitialClipboard"),
            server_clipboard_grace_time_ms: vnc_param_int(params, "ServerClipboardGraceTime").max(0)
                as u64,
            auto_reconnect: vnc_param_bool(params, "AutoReconnect"),
            keep_alive_interval_secs: vnc_param_int(params, "KeepAliveInterval").max(1) as u64,
            keep_alive_response_timeout_secs: vnc_param_int(params, "KeepAliveResponseTimeout")
                .max(1) as u64,
            dynamic_resolution: vnc_param_bool(params, "DynamicResolution"),
            hide_close_alert: vnc_param_bool(params, "HideCloseAlert"),
            password_store_offer: vnc_param_bool(params, "PasswordStoreOffer"),
            enable_toolbar: vnc_param_bool(params, "EnableToolbar"),
            enable_chat: vnc_param_bool(params, "EnableChat"),
            enable_remote_printing: vnc_param_bool(params, "EnableRemotePrinting"),
            change_server_default_printer: vnc_param_bool(params, "ChangeServerDefaultPrinter"),
            scale_print_output: vnc_param_bool(params, "ScalePrintOutput"),
            share_files: vnc_param_bool(params, "ShareFiles"),
            use_legacy_file_transfer: vnc_param_bool(params, "UseLegacyFileTransfer"),
            session_record_allow_user_control: vnc_param_bool(
                params,
                "SessionRecordAllowUserControl",
            ),
            session_record_all_sessions: vnc_param_bool(params, "SessionRecordAllSessions"),
            session_record_encoding_frame_rate: vnc_param_int(
                params,
                "SessionRecordEncodingFrameRate",
            )
            .clamp(1, 120) as u16,
            session_record_storage_folder: non_empty_secret(vnc_param_str(
                params,
                "SessionRecordStorageFolder",
            )),
            fetch_dir: non_empty_secret(vnc_param_str(params, "FetchDir")),
            monitor: non_empty_secret(vnc_param_str(params, "Monitor"))
                .or_else(|| non_empty_secret(vnc_param_str(params, "SelectDesktop"))),
            use_all_monitors: vnc_param_bool(params, "UseAllMonitors"),
            full_screen_monitors: parse_string_list(vnc_param_str(params, "FullScreenMonitors")),
            scaling_monitors: parse_string_list(vnc_param_str(params, "ScalingMonitors")),
            effective_params: params.clone(),
        }
    }

    pub fn effective_params_json_value(&self) -> Value {
        let mut object = Map::new();
        for (key, value) in &self.effective_params {
            object.insert(key.clone(), value.clone());
        }
        Value::Object(object)
    }

    pub fn resolved_params(&self) -> BTreeMap<String, Value> {
        let mut params = BTreeMap::new();
        params.insert("authMode".to_string(), json!(self.auth_mode.label()));
        params.insert(
            "encryptionPolicy".to_string(),
            json!(self.encryption_policy.label()),
        );
        params.insert("tlsMode".to_string(), json!(self.tls_mode.label()));
        params.insert(
            "preferredEncoding".to_string(),
            json!(self.preferred_encoding.label()),
        );
        params.insert("colorLevel".to_string(), json!(self.color_level.label()));
        params.insert("cursorMode".to_string(), json!(self.cursor_mode.label()));
        params.insert(
            "fullscreen".to_string(),
            json!(matches!(
                self.launch_window_mode,
                VncLaunchWindowMode::Maximized
            )),
        );
        params.insert(
            "fullScreenChangeResolution".to_string(),
            json!(self.full_screen_change_resolution),
        );
        params.insert("scalingMode".to_string(), json!(self.scaling_mode.label()));
        params.insert("scalePercent".to_string(), json!(self.scale_percent));
        params.insert("shared".to_string(), json!(self.shared_session));
        params.insert("clipboard".to_string(), json!(self.clipboard));
        params.insert(
            "allowClientClipboard".to_string(),
            json!(self.allow_client_clipboard),
        );
        params.insert(
            "allowServerClipboard".to_string(),
            json!(self.allow_server_clipboard),
        );
        params.insert(
            "sendInitialClipboard".to_string(),
            json!(self.send_initial_clipboard),
        );
        params.insert(
            "serverClipboardGraceTimeMs".to_string(),
            json!(self.server_clipboard_grace_time_ms),
        );
        params.insert("viewOnly".to_string(), json!(self.view_only));
        params.insert("acceptBell".to_string(), json!(self.accept_bell));
        params.insert("autoReconnect".to_string(), json!(self.auto_reconnect));
        params.insert(
            "keepAliveIntervalSecs".to_string(),
            json!(self.keep_alive_interval_secs),
        );
        params.insert(
            "keepAliveResponseTimeoutSecs".to_string(),
            json!(self.keep_alive_response_timeout_secs),
        );
        params.insert(
            "dynamicResolution".to_string(),
            json!(self.dynamic_resolution),
        );
        params.insert(
            "authCertificatePath".to_string(),
            json!(self.auth_certificate_path.clone()),
        );
        params.insert("showToolbar".to_string(), json!(self.enable_toolbar));
        params.insert("hideCloseAlert".to_string(), json!(self.hide_close_alert));
        params.insert(
            "passwordStoreOffer".to_string(),
            json!(self.password_store_offer),
        );
        params.insert("singleSignOn".to_string(), json!(self.single_sign_on));
        params.insert("enableChat".to_string(), json!(self.enable_chat));
        params.insert(
            "enableRemotePrinting".to_string(),
            json!(self.enable_remote_printing),
        );
        params.insert(
            "changeServerDefaultPrinter".to_string(),
            json!(self.change_server_default_printer),
        );
        params.insert(
            "scalePrintOutput".to_string(),
            json!(self.scale_print_output),
        );
        params.insert("shareFiles".to_string(), json!(self.share_files));
        params.insert(
            "useLegacyFileTransfer".to_string(),
            json!(self.use_legacy_file_transfer),
        );
        params.insert(
            "recordingAllowUserControl".to_string(),
            json!(self.session_record_allow_user_control),
        );
        params.insert(
            "recordingAllSessions".to_string(),
            json!(self.session_record_all_sessions),
        );
        params.insert(
            "recordingFrameRate".to_string(),
            json!(self.session_record_encoding_frame_rate),
        );
        params.insert(
            "recordingStorageFolder".to_string(),
            json!(self.session_record_storage_folder.clone()),
        );
        params.insert("fetchDir".to_string(), json!(self.fetch_dir.clone()));
        params.insert("monitor".to_string(), json!(self.monitor.clone()));
        params.insert("useAllMonitors".to_string(), json!(self.use_all_monitors));
        params.insert(
            "fullScreenMonitors".to_string(),
            json!(self.full_screen_monitors.clone()),
        );
        params.insert(
            "scalingMonitors".to_string(),
            json!(self.scaling_monitors.clone()),
        );
        params.insert("targetFps".to_string(), json!(self.target_fps));
        params.insert(
            "bandwidthMode".to_string(),
            json!(match self.bandwidth_mode {
                DesktopBandwidthMode::Unlimited => "unlimited",
                DesktopBandwidthMode::Manual => "manual",
                DesktopBandwidthMode::Auto => "auto",
            }),
        );
        params.insert(
            "bandwidthLimitKib".to_string(),
            json!(self.bandwidth_limit_kib),
        );
        params.insert(
            "requestedPixelFormat".to_string(),
            json!(match self.color_level {
                VncColorLevel::Full => "rgba8888",
                VncColorLevel::High => "rgb565",
                VncColorLevel::Medium => "rgb332",
                VncColorLevel::Low => "rgb222",
            }),
        );
        params
    }

    pub fn resolved_params_json_value(&self) -> Value {
        let mut object = Map::new();
        for (key, value) in self.resolved_params() {
            object.insert(key, value);
        }
        Value::Object(object)
    }
}

fn proxy_from_connection(
    config: &ConnectionConfigNodeDto,
    params: &BTreeMap<String, Value>,
) -> Option<DesktopProxyOptions> {
    if !vnc_param_bool(params, "ProxyTcpRfb") {
        return None;
    }

    if let Some(proxy) = explicit_proxy_from_connection(config) {
        return Some(proxy);
    }

    parse_proxy_auto_config(vnc_param_str(params, "ProxyAutoConfig"))
}

fn explicit_proxy_from_connection(config: &ConnectionConfigNodeDto) -> Option<DesktopProxyOptions> {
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

fn username_for_vnc_auth_mode(
    auth_mode: VncAuthMode,
    username: &str,
    single_sign_on: bool,
) -> Option<String> {
    match auth_mode {
        VncAuthMode::UserPass
        | VncAuthMode::RealVncRa2
        | VncAuthMode::RealVncRa2ne
        | VncAuthMode::UltraMsLogonIi
        | VncAuthMode::AppleArd => non_empty_secret(username)
            .or_else(|| single_sign_on.then(resolve_local_username).flatten()),
        VncAuthMode::Auto | VncAuthMode::None | VncAuthMode::VncPassword => None,
    }
}

fn resolve_local_username() -> Option<String> {
    std::env::var("USERNAME")
        .ok()
        .or_else(|| std::env::var("USER").ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn normalize_auth_certificate_path(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("<auto>") {
        return None;
    }
    Some(trimmed.to_string())
}

fn parse_proxy_auto_config(value: &str) -> Option<DesktopProxyOptions> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    let (scheme, authority) = if let Some((raw_scheme, raw_rest)) = trimmed.split_once("://") {
        (raw_scheme.trim(), raw_rest.trim())
    } else {
        ("http", trimmed)
    };
    let proxy_type = DesktopProxyType::from_config(scheme)?;
    let authority = authority
        .split(['/', ';', ' '])
        .find(|segment| !segment.trim().is_empty())
        .unwrap_or(authority)
        .trim();
    let (credentials, host_port) = authority
        .rsplit_once('@')
        .map_or((None, authority), |(creds, host)| {
            (Some(creds.trim()), host.trim())
        });
    let (host, port) = parse_proxy_host_port(host_port, proxy_type)?;
    let (username, password) = credentials
        .and_then(parse_proxy_credentials)
        .unwrap_or((None, None));

    Some(DesktopProxyOptions {
        proxy_type,
        host,
        port,
        username,
        password,
    })
}

fn parse_proxy_host_port(value: &str, proxy_type: DesktopProxyType) -> Option<(String, u16)> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(rest) = trimmed.strip_prefix('[') {
        let (host, port) = rest.split_once(']')?;
        let parsed_port = port
            .strip_prefix(':')
            .and_then(|current| current.parse::<u16>().ok())
            .unwrap_or_else(|| default_proxy_port(proxy_type));
        return Some((host.to_string(), parsed_port));
    }

    if let Some((host, port)) = trimmed.rsplit_once(':') {
        if !host.is_empty() {
            if let Ok(parsed_port) = port.parse::<u16>() {
                return Some((host.to_string(), parsed_port));
            }
        }
    }

    Some((trimmed.to_string(), default_proxy_port(proxy_type)))
}

fn parse_proxy_credentials(value: &str) -> Option<(Option<String>, Option<String>)> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }

    let (username, password) = trimmed
        .split_once(':')
        .map_or((trimmed, ""), |(user, pass)| (user.trim(), pass.trim()));

    Some((
        (!username.is_empty()).then(|| username.to_string()),
        (!password.is_empty()).then(|| password.to_string()),
    ))
}

fn default_proxy_port(proxy_type: DesktopProxyType) -> u16 {
    match proxy_type {
        DesktopProxyType::Http => 8080,
        DesktopProxyType::Socks5 => 1080,
    }
}

fn vnc_param_str<'a>(params: &'a BTreeMap<String, Value>, key: &str) -> &'a str {
    params.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn vnc_param_bool(params: &BTreeMap<String, Value>, key: &str) -> bool {
    match params.get(key) {
        Some(Value::Bool(current)) => *current,
        Some(Value::Number(current)) => current.as_i64().unwrap_or_default() != 0,
        Some(Value::String(current)) => matches!(
            current.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        ),
        _ => false,
    }
}

fn vnc_param_int(params: &BTreeMap<String, Value>, key: &str) -> i64 {
    match params.get(key) {
        Some(Value::Number(current)) => current.as_i64().unwrap_or_default(),
        Some(Value::Bool(current)) => i64::from(*current),
        Some(Value::String(current)) => current.trim().parse::<i64>().unwrap_or_default(),
        _ => 0,
    }
}

fn scaling_mode_from_param(value: &str) -> VncScalingMode {
    match value.trim().to_ascii_lowercase().as_str() {
        "fitstretch" => VncScalingMode::Fill,
        "scale100" => VncScalingMode::Actual,
        "custom" => VncScalingMode::Custom,
        _ => VncScalingMode::Fit,
    }
}

fn cursor_mode_from_params(params: &BTreeMap<String, Value>) -> VncCursorMode {
    if vnc_param_bool(params, "UseLocalCursor") {
        return VncCursorMode::Local;
    }
    if vnc_param_bool(params, "DotWhenNoCursor") {
        return VncCursorMode::Dot;
    }
    VncCursorMode::Remote
}

fn auth_mode_from_params(params: &BTreeMap<String, Value>) -> VncAuthMode {
    let has_username = !vnc_param_str(params, "UserName").trim().is_empty();
    let has_password = !vnc_param_str(params, "Password").trim().is_empty();
    if has_username && has_password {
        VncAuthMode::UserPass
    } else if has_password {
        VncAuthMode::VncPassword
    } else {
        VncAuthMode::Auto
    }
}

fn performance_from_quality(
    quality: &str,
) -> (u16, DesktopBandwidthMode, u32, DesktopPerformanceProfile) {
    match quality.trim().to_ascii_lowercase().as_str() {
        "auto" | "bestspeed" => (
            60,
            DesktopBandwidthMode::Unlimited,
            0,
            DesktopPerformanceProfile::Lan1080p60,
        ),
        "bestquality" => (
            60,
            DesktopBandwidthMode::Unlimited,
            0,
            DesktopPerformanceProfile::Qhd60,
        ),
        _ => (
            30,
            DesktopBandwidthMode::Auto,
            0,
            DesktopPerformanceProfile::WanBalanced,
        ),
    }
}

fn compression_level_from_quality(quality: &str) -> u8 {
    match quality.trim().to_ascii_lowercase().as_str() {
        "auto" | "bestspeed" => 2,
        "bestquality" => 8,
        "lossless" => 9,
        _ => 6,
    }
}

fn quality_level_from_quality(quality: &str) -> u8 {
    match quality.trim().to_ascii_lowercase().as_str() {
        "auto" | "bestspeed" => 8,
        "bestquality" => 9,
        "lossless" => 9,
        _ => 6,
    }
}

fn transport_priority_from_params(params: &BTreeMap<String, Value>) -> Vec<String> {
    let mut values = vec!["tcp".to_string()];
    if vnc_param_bool(params, "EnableUdpRfb") {
        values.push("quic".to_string());
    }
    if vnc_param_bool(params, "AllowCloudRelay") {
        values.push("relay".to_string());
    }
    values
}

fn parse_string_list(value: &str) -> Vec<String> {
    value
        .split([',', ';'])
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(ToOwned::to_owned)
        .collect()
}

fn parse_vnc_display_size(value: &str) -> DesktopDisplaySize {
    let trimmed = value.trim();
    let Some((width, height)) = trimmed.split_once('x') else {
        return DesktopDisplaySize::new(DEFAULT_VNC_DESKTOP_WIDTH, DEFAULT_VNC_DESKTOP_HEIGHT);
    };
    let Ok(width) = width.trim().parse::<u16>() else {
        return DesktopDisplaySize::new(DEFAULT_VNC_DESKTOP_WIDTH, DEFAULT_VNC_DESKTOP_HEIGHT);
    };
    let Ok(height) = height.trim().parse::<u16>() else {
        return DesktopDisplaySize::new(DEFAULT_VNC_DESKTOP_WIDTH, DEFAULT_VNC_DESKTOP_HEIGHT);
    };
    DesktopDisplaySize::new(width, height)
}
