use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSocketRuntimeConfig {
    pub transport: &'static str,
    pub url: String,
    pub token: String,
    pub window_id: String,
}

impl Default for WebSocketRuntimeConfig {
    fn default() -> Self {
        Self {
            transport: "native-websocket",
            url: String::new(),
            token: String::new(),
            window_id: String::new(),
        }
    }
}
