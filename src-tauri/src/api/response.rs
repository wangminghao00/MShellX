use serde::{Deserialize, Serialize};

use crate::errors::Result;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Default)]
pub enum ApiLocale {
    #[serde(rename = "zh-CN")]
    #[default]
    ZhCn,
    #[serde(rename = "zh-TW")]
    ZhTw,
    #[serde(rename = "en-US")]
    EnUs,
}

impl ApiLocale {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ZhCn => "zh-CN",
            Self::ZhTw => "zh-TW",
            Self::EnUs => "en-US",
        }
    }

    #[must_use]
    pub fn parse(raw: Option<String>) -> Self {
        match raw.as_deref() {
            Some("zh-TW") => Self::ZhTw,
            Some("en-US") => Self::EnUs,
            _ => Self::ZhCn,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(i32)]
pub enum ApiErrorCode {
    Success = 0,
    InvalidArgument = 1001,
    InvalidPayload = 1002,
    UnsupportedCommand = 1003,
    SerializationFailure = 1004,
    RpcTransportFailure = 1005,
    ConnectionNodeNotFound = 2001,
    ConnectionOperationFailed = 2002,
    SessionNotFound = 3001,
    RuntimeSessionNotFound = 3002,
    UnsupportedSessionCapability = 3003,
    SshFailure = 3101,
    SshNetworkFailure = 3102,
    SshPtyFailure = 3103,
    TelnetFailure = 3201,
    RloginFailure = 3202,
    MoshFailure = 3203,
    SerialFailure = 3204,
    RealtimeFailure = 3301,
    RdpFailure = 4101,
    VncFailure = 4201,
    RemoteFsFailure = 5001,
    TransferFailure = 5002,
    SchedulerFailure = 6001,
    MonitoringFailure = 7001,
    AuthenticationFailure = 8001,
    SshAuthenticationFailure = 8002,
    TrustFailure = 8003,
    ConfigFailure = 9001,
    DatabaseFailure = 9002,
    InternalFailure = 9003,
}

impl ApiErrorCode {
    #[must_use]
    pub const fn value(self) -> i32 {
        self as i32
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiData<T> {
    pub value: Option<T>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiResponse<T> {
    pub code: i32,
    pub data: ApiData<T>,
    pub msg: String,
}

impl<T> ApiResponse<T> {
    #[must_use]
    pub fn success(value: T) -> Self {
        Self {
            code: ApiErrorCode::Success.value(),
            data: ApiData { value: Some(value) },
            msg: String::new(),
        }
    }

    #[must_use]
    pub fn empty() -> Self {
        Self {
            code: ApiErrorCode::Success.value(),
            data: ApiData { value: None },
            msg: String::new(),
        }
    }

    #[must_use]
    pub fn error(code: ApiErrorCode, msg: String) -> Self {
        Self {
            code: code.value(),
            data: ApiData { value: None },
            msg,
        }
    }

    #[must_use]
    pub fn is_success(&self) -> bool {
        self.code == ApiErrorCode::Success.value()
    }
}

pub fn from_result<T>(locale: Option<String>, result: Result<T>) -> ApiResponse<T> {
    match result {
        Ok(value) => ApiResponse::success(value),
        Err(error) => ApiResponse::error(
            error.code(),
            error.localized_message(ApiLocale::parse(locale)),
        ),
    }
}

pub fn from_empty_result(locale: Option<String>, result: Result<()>) -> ApiResponse<()> {
    match result {
        Ok(()) => ApiResponse::empty(),
        Err(error) => ApiResponse::error(
            error.code(),
            error.localized_message(ApiLocale::parse(locale)),
        ),
    }
}

pub fn forward_response<T>(
    locale: Option<String>,
    result: Result<ApiResponse<T>>,
) -> ApiResponse<T> {
    match result {
        Ok(response) => response,
        Err(error) => ApiResponse::error(
            error.code(),
            error.localized_message(ApiLocale::parse(locale)),
        ),
    }
}

pub fn forward_empty_response(
    locale: Option<String>,
    result: Result<ApiResponse<()>>,
) -> ApiResponse<()> {
    match result {
        Ok(response) => response,
        Err(error) => ApiResponse::error(
            error.code(),
            error.localized_message(ApiLocale::parse(locale)),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::{ApiErrorCode, ApiLocale, ApiResponse};

    #[test]
    fn success_response_wraps_value_under_data_value() {
        let response = ApiResponse::success(serde_json::json!({ "id": 1, "name": "demo" }));
        let encoded = serde_json::to_value(response).unwrap();
        assert_eq!(
            encoded["code"],
            serde_json::json!(ApiErrorCode::Success.value())
        );
        assert_eq!(encoded["data"]["value"]["id"], serde_json::json!(1));
        assert_eq!(encoded["msg"], serde_json::json!(""));
    }

    #[test]
    fn empty_response_keeps_data_as_object() {
        let response: ApiResponse<()> = ApiResponse::empty();
        let encoded = serde_json::to_value(response).unwrap();
        assert!(encoded["data"].is_object());
        assert!(encoded["data"]["value"].is_null());
    }

    #[test]
    fn locale_parser_falls_back_to_zh_cn() {
        assert_eq!(ApiLocale::parse(Some("en-US".to_string())), ApiLocale::EnUs);
        assert_eq!(ApiLocale::parse(Some("zh-TW".to_string())), ApiLocale::ZhTw);
        assert_eq!(
            ApiLocale::parse(Some("unknown".to_string())),
            ApiLocale::ZhCn
        );
        assert_eq!(ApiLocale::parse(None), ApiLocale::ZhCn);
    }
}
