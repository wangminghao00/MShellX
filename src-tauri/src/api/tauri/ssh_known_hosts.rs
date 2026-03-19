use serde::Deserialize;

use crate::api::tauri::support::{normalize_required_string, require_positive_dimension};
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
pub async fn ssh_known_hosts_approve(request: SshKnownHostApproveRequest) -> Result<()> {
    let host = normalize_required_string(request.host, "host")?;
    let port = require_positive_dimension(request.port, "port")?;
    let key_type = normalize_required_string(request.key_type, "key_type")?;
    let fingerprint = normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;

    SshKnownHosts::new().approve(
        &SshKnownHostTarget::new(&host, port),
        &key_type,
        &fingerprint,
    )
}
