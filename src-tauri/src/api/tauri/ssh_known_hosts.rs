use serde::Deserialize;

use crate::api::response::ApiResponse;
use crate::api::tauri::support::{ensure_non_blank, ok_empty};
use crate::errors::Result;
use crate::services::ssh::{SshKnownHostTarget, SshKnownHosts};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKnownHostApproveRequest {
    pub host: String,
    pub port: u16,
    pub key_type: String,
    pub fingerprint_sha256: String,
}

#[tauri::command]
pub async fn ssh_known_hosts_approve(
    request: SshKnownHostApproveRequest,
    locale: Option<String>,
) -> Result<ApiResponse<()>> {
    ok_empty(
        locale,
        (|| {
            ensure_non_blank(&request.host, "host")?;
            ensure_non_blank(&request.key_type, "key_type")?;
            ensure_non_blank(&request.fingerprint_sha256, "fingerprint_sha256")?;
            SshKnownHosts::new().approve(
                &SshKnownHostTarget::new(&request.host, request.port),
                &request.key_type,
                &request.fingerprint_sha256,
            )
        })(),
    )
}
