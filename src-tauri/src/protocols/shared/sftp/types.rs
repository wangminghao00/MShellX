use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpFileInfo {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub is_dir: bool,
    pub permissions: u32,
    pub modified: u64,
    pub uid: Option<u32>,
    pub gid: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpTextFile {
    pub content: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpProgressPayload {
    pub task_id: String,
    pub session_id: String,
    pub direction: &'static str,
    pub path: String,
    pub status: &'static str,
    pub error: Option<String>,
    pub progress: u8,
    pub transferred: u64,
    pub total: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferRetryPayload {
    pub task_id: String,
    pub session_id: String,
    pub attempt: usize,
    pub max_attempts: usize,
    pub delay_ms: u64,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferStatePayload {
    pub task_id: String,
    pub session_id: String,
    pub direction: &'static str,
    pub path: String,
    pub state: &'static str,
    pub reason: Option<String>,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{SftpFileInfo, SftpProgressPayload, SftpTextFile};

    #[test]
    fn contract_sftp_file_info_serializes_camel_case_fields() {
        let info = SftpFileInfo {
            name: "deploy.log".to_string(),
            path: "/var/log/deploy.log".to_string(),
            size: 512,
            is_dir: false,
            permissions: 0o644,
            modified: 12345,
            uid: Some(1000),
            gid: Some(1001),
        };

        let encoded = serde_json::to_value(info).expect("sftp file info should encode");

        assert_eq!(encoded["name"], json!("deploy.log"));
        assert_eq!(encoded["path"], json!("/var/log/deploy.log"));
        assert_eq!(encoded["size"], json!(512));
        assert_eq!(encoded["isDir"], json!(false));
        assert_eq!(encoded["permissions"], json!(420));
        assert_eq!(encoded["modified"], json!(12345));
        assert_eq!(encoded["uid"], json!(1000));
        assert_eq!(encoded["gid"], json!(1001));
    }

    #[test]
    fn contract_sftp_progress_payload_serializes_camel_case_fields() {
        let payload = SftpProgressPayload {
            task_id: "task-1".to_string(),
            session_id: "session-1".to_string(),
            direction: "download",
            path: "/var/log/app.log".to_string(),
            status: "running",
            error: None,
            progress: 75,
            transferred: 750,
            total: 1000,
        };

        let encoded = serde_json::to_value(payload).expect("sftp progress payload should encode");

        assert_eq!(encoded["taskId"], json!("task-1"));
        assert_eq!(encoded["sessionId"], json!("session-1"));
        assert_eq!(encoded["direction"], json!("download"));
        assert_eq!(encoded["path"], json!("/var/log/app.log"));
        assert_eq!(encoded["status"], json!("running"));
        assert_eq!(encoded["error"], serde_json::Value::Null);
        assert_eq!(encoded["progress"], json!(75));
        assert_eq!(encoded["transferred"], json!(750));
        assert_eq!(encoded["total"], json!(1000));
    }

    #[test]
    fn contract_sftp_text_file_serializes_camel_case_fields() {
        let payload = SftpTextFile {
            content: "hello".to_string(),
            size: 5,
        };

        let encoded = serde_json::to_value(payload).expect("sftp text file should encode");

        assert_eq!(encoded["content"], json!("hello"));
        assert_eq!(encoded["size"], json!(5));
    }
}
