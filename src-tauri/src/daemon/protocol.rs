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
