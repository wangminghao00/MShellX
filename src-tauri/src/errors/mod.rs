//! Application error types and utilities.

use anyhow::anyhow;
use serde::Serialize;

use crate::api::response::{ApiErrorCode, ApiLocale};

#[derive(Debug, Clone)]
pub enum AppErrorKind {
    Config,
    InvalidArgumentRequired { field: String },
    InvalidArgumentPositive { field: String },
    InvalidArgumentAbsolutePath { field: String },
    InvalidPayload { context: String },
    Serialization { context: String },
    UnsupportedCommand { command: String },
    RpcTransport,
    SessionNotFound { session_id: String },
    RuntimeSessionNotFound { session_id: String },
    UnsupportedSessionCapability { capability: String },
    ConnectionNodeNotFound,
    Database,
    Ssh,
    SshAuth,
    SshNetwork,
    SshPty,
    Transfer { detail: String },
    Http,
    WebSocket,
    Auth,
    Other,
}

/// Application-wide error wrapper backed by `anyhow::Error`.
#[derive(Debug)]
pub struct AppError {
    inner: anyhow::Error,
    kind: AppErrorKind,
}

impl AppError {
    #[must_use]
    pub fn new(inner: anyhow::Error) -> Self {
        Self {
            inner,
            kind: AppErrorKind::Other,
        }
    }

    #[must_use]
    pub fn with_kind(inner: anyhow::Error, kind: AppErrorKind) -> Self {
        Self { inner, kind }
    }

    #[must_use]
    pub fn into_anyhow(self) -> anyhow::Error {
        self.inner
    }

    #[must_use]
    pub fn kind(&self) -> &AppErrorKind {
        &self.kind
    }

    #[must_use]
    pub fn code(&self) -> ApiErrorCode {
        match &self.kind {
            AppErrorKind::Config => ApiErrorCode::ConfigFailure,
            AppErrorKind::InvalidArgumentRequired { .. }
            | AppErrorKind::InvalidArgumentPositive { .. }
            | AppErrorKind::InvalidArgumentAbsolutePath { .. } => ApiErrorCode::InvalidArgument,
            AppErrorKind::InvalidPayload { .. } => ApiErrorCode::InvalidPayload,
            AppErrorKind::Serialization { .. } => ApiErrorCode::SerializationFailure,
            AppErrorKind::UnsupportedCommand { .. } => ApiErrorCode::UnsupportedCommand,
            AppErrorKind::RpcTransport => ApiErrorCode::RpcTransportFailure,
            AppErrorKind::SessionNotFound { .. } => ApiErrorCode::SessionNotFound,
            AppErrorKind::RuntimeSessionNotFound { .. } => ApiErrorCode::RuntimeSessionNotFound,
            AppErrorKind::UnsupportedSessionCapability { .. } => {
                ApiErrorCode::UnsupportedSessionCapability
            }
            AppErrorKind::ConnectionNodeNotFound => ApiErrorCode::ConnectionNodeNotFound,
            AppErrorKind::Database => ApiErrorCode::DatabaseFailure,
            AppErrorKind::Ssh => ApiErrorCode::SshFailure,
            AppErrorKind::SshAuth => ApiErrorCode::SshAuthenticationFailure,
            AppErrorKind::SshNetwork => ApiErrorCode::SshNetworkFailure,
            AppErrorKind::SshPty => ApiErrorCode::SshPtyFailure,
            AppErrorKind::Transfer { .. } => ApiErrorCode::TransferFailure,
            AppErrorKind::Http => ApiErrorCode::RpcTransportFailure,
            AppErrorKind::WebSocket => ApiErrorCode::RealtimeFailure,
            AppErrorKind::Auth => ApiErrorCode::AuthenticationFailure,
            AppErrorKind::Other => classify_other_code(&self.to_string()),
        }
    }

    #[must_use]
    pub fn localized_message(&self, locale: ApiLocale) -> String {
        match &self.kind {
            AppErrorKind::InvalidArgumentRequired { field } => match locale {
                ApiLocale::ZhCn => format!("参数 `{field}` 不能为空"),
                ApiLocale::ZhTw => format!("參數 `{field}` 不可為空"),
                ApiLocale::EnUs => format!("Parameter `{field}` is required"),
            },
            AppErrorKind::InvalidArgumentPositive { field } => match locale {
                ApiLocale::ZhCn => format!("参数 `{field}` 必须大于 0"),
                ApiLocale::ZhTw => format!("參數 `{field}` 必須大於 0"),
                ApiLocale::EnUs => format!("Parameter `{field}` must be greater than 0"),
            },
            AppErrorKind::InvalidArgumentAbsolutePath { field } => match locale {
                ApiLocale::ZhCn => format!("参数 `{field}` 必须是绝对路径"),
                ApiLocale::ZhTw => format!("參數 `{field}` 必須是絕對路徑"),
                ApiLocale::EnUs => format!("Parameter `{field}` must be an absolute path"),
            },
            AppErrorKind::SessionNotFound { .. } => {
                localize(locale, "会话不存在", "會話不存在", "Session not found")
            }
            AppErrorKind::RuntimeSessionNotFound { .. } => localize(
                locale,
                "运行时会话不存在",
                "執行階段會話不存在",
                "Runtime session not found",
            ),
            AppErrorKind::UnsupportedSessionCapability { capability } => match locale {
                ApiLocale::ZhCn => format!("当前会话不支持 `{capability}` 能力"),
                ApiLocale::ZhTw => format!("目前會話不支援 `{capability}` 能力"),
                ApiLocale::EnUs => {
                    format!("Current session does not support capability `{capability}`")
                }
            },
            AppErrorKind::UnsupportedCommand { .. } => localize(
                locale,
                "不支持的命令",
                "不支援的命令",
                "Unsupported command",
            ),
            AppErrorKind::ConnectionNodeNotFound => localize(
                locale,
                "未找到连接节点",
                "找不到連線節點",
                "Connection node not found",
            ),
            AppErrorKind::Config => localize(
                locale,
                "配置加载失败",
                "設定載入失敗",
                "Configuration failed",
            ),
            AppErrorKind::Database => localize(
                locale,
                "数据库操作失败",
                "資料庫操作失敗",
                "Database operation failed",
            ),
            AppErrorKind::Ssh => localize_detail(
                locale,
                "SSH 操作失败",
                "SSH 操作失敗",
                "SSH operation failed",
                extract_error_detail(&self.to_string(), "SSH error: "),
            ),
            AppErrorKind::SshAuth => localize(
                locale,
                "SSH 认证失败",
                "SSH 驗證失敗",
                "SSH authentication failed",
            ),
            AppErrorKind::SshNetwork => localize(
                locale,
                "SSH 网络连接失败",
                "SSH 網路連線失敗",
                "SSH network operation failed",
            ),
            AppErrorKind::SshPty => localize(
                locale,
                "SSH 终端初始化失败",
                "SSH 終端初始化失敗",
                "SSH PTY initialization failed",
            ),
            AppErrorKind::Transfer { detail } => match locale {
                ApiLocale::ZhCn => format!("文件传输失败：{detail}"),
                ApiLocale::ZhTw => format!("檔案傳輸失敗：{detail}"),
                ApiLocale::EnUs => format!("File transfer failed: {detail}"),
            },
            AppErrorKind::Http | AppErrorKind::RpcTransport => localize(
                locale,
                "本地服务通信失败",
                "本地服務通訊失敗",
                "Local service transport failed",
            ),
            AppErrorKind::WebSocket => localize(
                locale,
                "实时通道操作失败",
                "即時通道操作失敗",
                "Realtime channel failed",
            ),
            AppErrorKind::Auth => localize(locale, "认证失败", "驗證失敗", "Authentication failed"),
            AppErrorKind::InvalidPayload { .. } => localize(
                locale,
                "请求数据无效",
                "請求資料無效",
                "Invalid request payload",
            ),
            AppErrorKind::Serialization { .. } => localize(
                locale,
                "响应序列化失败",
                "回應序列化失敗",
                "Response serialization failed",
            ),
            AppErrorKind::Other => localize_other(locale, self.code()),
        }
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Config(error: config_error::ConfigError) -> Self {
        Self::with_kind(
            anyhow!("Configuration error: {error}"),
            AppErrorKind::Config,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn InvalidArgumentRequired(field: impl Into<String>) -> Self {
        let field = field.into();
        Self::with_kind(
            anyhow!("Invalid {field}: value is required"),
            AppErrorKind::InvalidArgumentRequired { field },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn InvalidArgumentPositive(field: impl Into<String>) -> Self {
        let field = field.into();
        Self::with_kind(
            anyhow!("Invalid {field}: value must be greater than 0"),
            AppErrorKind::InvalidArgumentPositive { field },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn InvalidArgumentAbsolutePath(field: impl Into<String>) -> Self {
        let field = field.into();
        Self::with_kind(
            anyhow!("Invalid {field}: value must be an absolute path"),
            AppErrorKind::InvalidArgumentAbsolutePath { field },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn InvalidPayload(context: impl Into<String>) -> Self {
        let context = context.into();
        Self::with_kind(
            anyhow!("Invalid payload: {context}"),
            AppErrorKind::InvalidPayload { context },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Serialization(context: impl Into<String>) -> Self {
        let context = context.into();
        Self::with_kind(
            anyhow!("Serialization failed: {context}"),
            AppErrorKind::Serialization { context },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn UnsupportedCommand(command: impl Into<String>) -> Self {
        let command = command.into();
        Self::with_kind(
            anyhow!("Unsupported daemon command: {command}"),
            AppErrorKind::UnsupportedCommand { command },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn RpcTransport(message: String) -> Self {
        Self::with_kind(
            anyhow!("RPC transport error: {message}"),
            AppErrorKind::RpcTransport,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn SessionNotFound(session_id: String) -> Self {
        Self::with_kind(
            anyhow!("Session not found: {session_id}"),
            AppErrorKind::SessionNotFound { session_id },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn RuntimeSessionNotFound(session_id: String) -> Self {
        Self::with_kind(
            anyhow!("Runtime session not found: {session_id}"),
            AppErrorKind::RuntimeSessionNotFound { session_id },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn UnsupportedSessionCapability(session_id: String, capability: String) -> Self {
        Self::with_kind(
            anyhow!("Session {session_id} does not support capability {capability}"),
            AppErrorKind::UnsupportedSessionCapability { capability },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn ConnectionNodeNotFound(id: String) -> Self {
        Self::with_kind(
            anyhow!("Connection node not found: {id}"),
            AppErrorKind::ConnectionNodeNotFound,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Database(message: String) -> Self {
        Self::with_kind(anyhow!("Database error: {message}"), AppErrorKind::Database)
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Ssh(message: String) -> Self {
        Self::with_kind(anyhow!("SSH error: {message}"), AppErrorKind::Ssh)
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn SshAuth(message: String) -> Self {
        Self::with_kind(
            anyhow!("SSH authentication error: {message}"),
            AppErrorKind::SshAuth,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn SshNetwork(message: String) -> Self {
        Self::with_kind(
            anyhow!("SSH network error: {message}"),
            AppErrorKind::SshNetwork,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn SshPty(message: String) -> Self {
        Self::with_kind(anyhow!("SSH PTY error: {message}"), AppErrorKind::SshPty)
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Transfer(message: String) -> Self {
        Self::with_kind(
            anyhow!("Transfer error: {message}"),
            AppErrorKind::Transfer { detail: message },
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Http(message: String) -> Self {
        Self::with_kind(anyhow!("HTTP server error: {message}"), AppErrorKind::Http)
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn WebSocket(message: String) -> Self {
        Self::with_kind(
            anyhow!("WebSocket error: {message}"),
            AppErrorKind::WebSocket,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Auth(message: String) -> Self {
        Self::with_kind(
            anyhow!("Authentication failed: {message}"),
            AppErrorKind::Auth,
        )
    }

    #[allow(non_snake_case)]
    #[must_use]
    pub fn Other(message: String) -> Self {
        Self::with_kind(anyhow!(message), AppErrorKind::Other)
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}", self.inner)
    }
}

impl std::error::Error for AppError {}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

impl From<anyhow::Error> for AppError {
    fn from(value: anyhow::Error) -> Self {
        Self::new(value)
    }
}

impl From<std::io::Error> for AppError {
    fn from(value: std::io::Error) -> Self {
        Self::new(value.into())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(value: serde_json::Error) -> Self {
        Self::InvalidPayload(value.to_string())
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(value: rusqlite::Error) -> Self {
        Self::Database(value.to_string())
    }
}

fn localize(locale: ApiLocale, zh_cn: &str, zh_tw: &str, en_us: &str) -> String {
    match locale {
        ApiLocale::ZhCn => zh_cn.to_string(),
        ApiLocale::ZhTw => zh_tw.to_string(),
        ApiLocale::EnUs => en_us.to_string(),
    }
}

fn localize_detail(
    locale: ApiLocale,
    zh_cn: &str,
    zh_tw: &str,
    en_us: &str,
    detail: Option<&str>,
) -> String {
    let base = localize(locale, zh_cn, zh_tw, en_us);
    match detail.map(str::trim).filter(|value| !value.is_empty()) {
        Some(value) => format!("{base}：{value}"),
        None => base,
    }
}

fn extract_error_detail<'a>(message: &'a str, prefix: &str) -> Option<&'a str> {
    message.strip_prefix(prefix)
}

fn classify_other_code(message: &str) -> ApiErrorCode {
    let lower = message.to_ascii_lowercase();
    if lower.contains("unsupported daemon command") {
        ApiErrorCode::UnsupportedCommand
    } else if lower.contains("vnc") || lower.contains("vencrypt") || lower.contains("tight") {
        ApiErrorCode::VncFailure
    } else if lower.contains("rdp") {
        ApiErrorCode::RdpFailure
    } else if lower.contains("mosh") {
        ApiErrorCode::MoshFailure
    } else if lower.contains("rlogin") {
        ApiErrorCode::RloginFailure
    } else if lower.contains("telnet") {
        ApiErrorCode::TelnetFailure
    } else if lower.contains("serial") {
        ApiErrorCode::SerialFailure
    } else if lower.contains("sftp") || lower.contains("remote_fs") || lower.contains("remote fs") {
        ApiErrorCode::RemoteFsFailure
    } else if lower.contains("transfer") {
        ApiErrorCode::TransferFailure
    } else if lower.contains("scheduler") || lower.contains("cron") || lower.contains("task") {
        ApiErrorCode::SchedulerFailure
    } else if lower.contains("monitor") || lower.contains("process") {
        ApiErrorCode::MonitoringFailure
    } else if lower.contains("websocket") || lower.contains("realtime") {
        ApiErrorCode::RealtimeFailure
    } else if lower.contains("trust")
        || lower.contains("certificate")
        || lower.contains("fingerprint")
    {
        ApiErrorCode::TrustFailure
    } else if lower.contains("auth") {
        ApiErrorCode::AuthenticationFailure
    } else if lower.contains("proxy") || lower.contains("http") || lower.contains("rpc") {
        ApiErrorCode::RpcTransportFailure
    } else if lower.contains("connection") {
        ApiErrorCode::ConnectionOperationFailed
    } else {
        ApiErrorCode::InternalFailure
    }
}

fn localize_other(locale: ApiLocale, code: ApiErrorCode) -> String {
    match code {
        ApiErrorCode::UnsupportedCommand => localize(
            locale,
            "不支持的命令",
            "不支援的命令",
            "Unsupported command",
        ),
        ApiErrorCode::VncFailure => localize(
            locale,
            "VNC 会话操作失败",
            "VNC 會話操作失敗",
            "VNC operation failed",
        ),
        ApiErrorCode::RdpFailure => localize(
            locale,
            "RDP 会话操作失败",
            "RDP 會話操作失敗",
            "RDP operation failed",
        ),
        ApiErrorCode::MoshFailure => localize(
            locale,
            "MOSH 操作失败",
            "MOSH 操作失敗",
            "MOSH operation failed",
        ),
        ApiErrorCode::RloginFailure => localize(
            locale,
            "Rlogin 操作失败",
            "Rlogin 操作失敗",
            "Rlogin operation failed",
        ),
        ApiErrorCode::TelnetFailure => localize(
            locale,
            "Telnet 操作失败",
            "Telnet 操作失敗",
            "Telnet operation failed",
        ),
        ApiErrorCode::SerialFailure => localize(
            locale,
            "串口会话操作失败",
            "序列埠會話操作失敗",
            "Serial session operation failed",
        ),
        ApiErrorCode::RemoteFsFailure => localize(
            locale,
            "远程文件操作失败",
            "遠端檔案操作失敗",
            "Remote file operation failed",
        ),
        ApiErrorCode::TransferFailure => localize(
            locale,
            "文件传输失败",
            "檔案傳輸失敗",
            "File transfer failed",
        ),
        ApiErrorCode::SchedulerFailure => localize(
            locale,
            "任务调度失败",
            "任務排程失敗",
            "Scheduler operation failed",
        ),
        ApiErrorCode::MonitoringFailure => localize(
            locale,
            "监控操作失败",
            "監控操作失敗",
            "Monitoring operation failed",
        ),
        ApiErrorCode::RealtimeFailure => localize(
            locale,
            "实时通道操作失败",
            "即時通道操作失敗",
            "Realtime channel failed",
        ),
        ApiErrorCode::TrustFailure => localize(
            locale,
            "安全信任校验失败",
            "安全信任驗證失敗",
            "Security trust validation failed",
        ),
        ApiErrorCode::RpcTransportFailure => localize(
            locale,
            "本地服务通信失败",
            "本地服務通訊失敗",
            "Local service transport failed",
        ),
        ApiErrorCode::ConnectionOperationFailed => localize(
            locale,
            "连接管理操作失败",
            "連線管理操作失敗",
            "Connection operation failed",
        ),
        ApiErrorCode::AuthenticationFailure => {
            localize(locale, "认证失败", "驗證失敗", "Authentication failed")
        }
        _ => localize(locale, "内部错误", "內部錯誤", "Internal error"),
    }
}

pub mod config_error;

/// Result alias for application operations.
pub type Result<T> = std::result::Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::AppError;
    use crate::api::response::{ApiErrorCode, ApiLocale};

    #[test]
    fn invalid_argument_required_maps_to_localized_message() {
        let error = AppError::InvalidArgumentRequired("session_id");
        assert_eq!(error.code(), ApiErrorCode::InvalidArgument);
        assert_eq!(
            error.localized_message(ApiLocale::EnUs),
            "Parameter `session_id` is required"
        );
    }

    #[test]
    fn ssh_auth_maps_to_security_domain_code() {
        let error = AppError::SshAuth("permission denied".to_string());
        assert_eq!(error.code(), ApiErrorCode::SshAuthenticationFailure);
    }

    #[test]
    fn transfer_error_keeps_transfer_code_and_detail() {
        let error = AppError::Transfer(
            "Prepare local download directory failed - Access is denied".to_string(),
        );
        assert_eq!(error.code(), ApiErrorCode::TransferFailure);
        assert_eq!(
            error.localized_message(ApiLocale::EnUs),
            "File transfer failed: Prepare local download directory failed - Access is denied"
        );
    }

    #[test]
    fn ssh_error_localizes_with_detail() {
        let error = AppError::Ssh("Open remote download source failed - Permission denied".into());
        assert_eq!(
            error.localized_message(ApiLocale::ZhCn),
            "SSH 操作失败：Open remote download source failed - Permission denied"
        );
    }

    #[test]
    fn other_vnc_message_maps_to_vnc_code() {
        let error = AppError::Other("VNC handshake failed".to_string());
        assert_eq!(error.code(), ApiErrorCode::VncFailure);
        assert_eq!(error.localized_message(ApiLocale::ZhCn), "VNC 会话操作失败");
    }
}
