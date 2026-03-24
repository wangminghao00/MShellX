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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::SshKnownHostApproveRequest;

    #[test]
    fn contract_ssh_known_host_approve_request_deserializes_camel_case_fields() {
        let raw = json!({
            "host": "example.test",
            "port": 22,
            "keyType": "ssh-ed25519",
            "fingerprintSha256": "SHA256:demo"
        });

        let decoded: SshKnownHostApproveRequest =
            serde_json::from_value(raw).expect("ssh known host request should decode");

        assert_eq!(decoded.host, "example.test");
        assert_eq!(decoded.port, 22);
        assert_eq!(decoded.key_type, "ssh-ed25519");
        assert_eq!(decoded.fingerprint_sha256, "SHA256:demo");
    }
}
