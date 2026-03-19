use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupVncViewerCliRequestDto {
    pub connection_id: String,
    pub display_name: String,
    pub host: String,
    pub port: u16,
    pub tls_server_name: Option<String>,
    pub fullscreen: bool,
    pub view_only: bool,
    pub shared_session: bool,
    pub preferred_encoding: String,
    pub quality_level: u8,
    pub compression_level: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupVncViewerCliLaunchResultDto {
    pub connection_id: String,
    pub display_name: String,
    pub host: String,
    pub port: u16,
    pub tls_server_name: Option<String>,
    pub runtime_session_id: String,
    pub message: String,
}
