use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::api::response::{ApiLocale, ApiResponse};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum DaemonClientMessage {
    Invoke {
        token: String,
        locale: ApiLocale,
        command: String,
        payload: Value,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum DaemonServerMessage {
    InvokeResult { response: ApiResponse<Value> },
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{DaemonClientMessage, DaemonServerMessage};
    use crate::api::response::{ApiLocale, ApiResponse};

    #[test]
    fn contract_daemon_invoke_message_serializes_with_camel_case_fields() {
        let message = DaemonClientMessage::Invoke {
            token: "token-1".to_string(),
            locale: ApiLocale::EnUs,
            command: "connections_list".to_string(),
            payload: json!({ "windowId": "main-window" }),
        };

        let encoded = serde_json::to_value(message).expect("invoke message should encode");

        assert_eq!(encoded["type"], json!("invoke"));
        assert_eq!(encoded["token"], json!("token-1"));
        assert_eq!(encoded["locale"], json!("en-US"));
        assert_eq!(encoded["command"], json!("connections_list"));
        assert_eq!(encoded["payload"]["windowId"], json!("main-window"));
    }

    #[test]
    fn contract_daemon_invoke_result_preserves_response_shape() {
        let message = DaemonServerMessage::InvokeResult {
            response: ApiResponse::success(json!({ "status": "ok" })),
        };

        let encoded = serde_json::to_value(message).expect("invoke result message should encode");

        assert_eq!(encoded["type"], json!("invokeResult"));
        assert_eq!(encoded["response"]["code"], json!(0));
        assert_eq!(encoded["response"]["data"]["value"]["status"], json!("ok"));
    }
}
