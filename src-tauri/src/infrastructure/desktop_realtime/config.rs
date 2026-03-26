use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopWebSocketRuntimeConfig {
    pub transport: String,
    pub url: String,
    pub token: String,
    pub window_id: String,
    pub session_id: String,
}
