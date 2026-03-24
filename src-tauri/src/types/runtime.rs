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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{StartupVncViewerCliLaunchResultDto, StartupVncViewerCliRequestDto};

    #[test]
    fn contract_startup_vnc_viewer_request_serializes_stably() {
        let request = StartupVncViewerCliRequestDto {
            connection_id: "conn-1".to_string(),
            display_name: "Viewer".to_string(),
            host: "10.0.0.5".to_string(),
            port: 5901,
            tls_server_name: Some("vnc.example.test".to_string()),
            fullscreen: true,
            view_only: false,
            shared_session: true,
            preferred_encoding: "tight".to_string(),
            quality_level: 6,
            compression_level: 7,
        };

        let encoded =
            serde_json::to_value(request).expect("startup vnc viewer request should encode");

        assert_eq!(encoded["connectionId"], json!("conn-1"));
        assert_eq!(encoded["displayName"], json!("Viewer"));
        assert_eq!(encoded["host"], json!("10.0.0.5"));
        assert_eq!(encoded["tlsServerName"], json!("vnc.example.test"));
        assert_eq!(encoded["fullscreen"], json!(true));
        assert_eq!(encoded["qualityLevel"], json!(6));
        assert_eq!(encoded["compressionLevel"], json!(7));
    }

    #[test]
    fn contract_startup_vnc_viewer_launch_result_serializes_runtime_session_id() {
        let result = StartupVncViewerCliLaunchResultDto {
            connection_id: "conn-2".to_string(),
            display_name: "Viewer".to_string(),
            host: "10.0.0.6".to_string(),
            port: 5900,
            tls_server_name: None,
            runtime_session_id: "runtime-2".to_string(),
            message: "ok".to_string(),
        };

        let encoded =
            serde_json::to_value(result).expect("startup vnc viewer result should encode");

        assert_eq!(encoded["connectionId"], json!("conn-2"));
        assert_eq!(encoded["runtimeSessionId"], json!("runtime-2"));
        assert_eq!(encoded["message"], json!("ok"));
    }
}
