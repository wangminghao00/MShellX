use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSocketRuntimeConfig {
    pub transport: String,
    pub url: String,
    pub token: String,
    pub window_id: String,
}

impl Default for WebSocketRuntimeConfig {
    fn default() -> Self {
        Self {
            transport: "native-websocket".to_string(),
            url: String::new(),
            token: String::new(),
            window_id: String::new(),
        }
    }
}
