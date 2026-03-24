use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::api::response::{ApiLocale, ApiResponse};
use crate::protocols::shared::desktop::DesktopViewerControlEventV2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum DaemonClientMessage {
    Invoke {
        token: String,
        locale: ApiLocale,
        command: String,
        payload: Value,
    },
    AttachDesktopViewer {
        token: String,
        locale: ApiLocale,
        session_id: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum DaemonServerMessage {
    InvokeResult { response: ApiResponse<Value> },
    ViewerReady,
    ViewerControl { event: DesktopViewerControlEventV2 },
    ViewerFrame { payload_base64: String },
    ViewerClosed { reason: Option<String> },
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
    fn contract_daemon_attach_viewer_message_uses_current_wire_shape() {
        let message = DaemonClientMessage::AttachDesktopViewer {
            token: "token-2".to_string(),
            locale: ApiLocale::ZhCn,
            session_id: "session-42".to_string(),
        };

        let encoded =
            serde_json::to_value(message.clone()).expect("attach viewer message should encode");

        assert_eq!(encoded["type"], json!("attachDesktopViewer"));
        assert_eq!(encoded["token"], json!("token-2"));
        assert_eq!(encoded["locale"], json!("zh-CN"));
        assert_eq!(encoded["session_id"], json!("session-42"));

        let decoded: DaemonClientMessage =
            serde_json::from_value(encoded).expect("attach viewer message should decode");

        match decoded {
            DaemonClientMessage::AttachDesktopViewer {
                token,
                locale,
                session_id,
            } => {
                assert_eq!(token, "token-2");
                assert_eq!(locale, ApiLocale::ZhCn);
                assert_eq!(session_id, "session-42");
            }
            other => panic!("expected attachDesktopViewer message, got {other:?}"),
        }
    }

    #[test]
    fn contract_daemon_viewer_closed_message_serializes_reason_field() {
        let message = DaemonServerMessage::ViewerClosed {
            reason: Some("Viewer rejected".to_string()),
        };

        let encoded =
            serde_json::to_value(message).expect("viewer closed message should encode");

        assert_eq!(encoded["type"], json!("viewerClosed"));
        assert_eq!(encoded["reason"], json!("Viewer rejected"));
    }

    #[test]
    fn contract_daemon_invoke_result_preserves_response_shape() {
        let message = DaemonServerMessage::InvokeResult {
            response: ApiResponse::success(json!({ "status": "ok" })),
        };

        let encoded =
            serde_json::to_value(message).expect("invoke result message should encode");

        assert_eq!(encoded["type"], json!("invokeResult"));
        assert_eq!(encoded["response"]["code"], json!(0));
        assert_eq!(encoded["response"]["data"]["value"]["status"], json!("ok"));
    }
}
