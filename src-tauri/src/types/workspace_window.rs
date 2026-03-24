use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::ConnectionProtocol;

pub const WORKSPACE_LAUNCH_CONTEXT_ENV: &str = "MSHELLX_WORKSPACE_LAUNCH_CONTEXT_B64";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceWindowIntentKind {
    TransferTerminalTab,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceWindowIntentStatus {
    Pending,
    Claimed,
    Committed,
    Aborted,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowIntentRecordDto {
    pub intent_id: String,
    pub kind: WorkspaceWindowIntentKind,
    pub status: WorkspaceWindowIntentStatus,
    pub payload: Value,
    pub source_window_id: Option<String>,
    pub target_window_id: Option<String>,
    pub preferred_title: Option<String>,
    pub reason: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub expires_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowIntentCreateResultDto {
    pub intent_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowIntentCreateRequest {
    pub kind: WorkspaceWindowIntentKind,
    pub payload: Value,
    pub preferred_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowIntentLookupRequest {
    pub intent_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowIntentAbortRequest {
    pub intent_id: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum WorkspaceWindowLaunchContextDto {
    TransferExistingTerminal {
        transfer_id: String,
    },
    OpenConnectionInNewProcess {
        connection_id: String,
        node_name: String,
        node_ip: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowSpawnProcessRequest {
    pub launch_context: WorkspaceWindowLaunchContextDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowSpawnProcessResultDto {
    pub pid: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowSearchStateDto {
    pub query: String,
    pub active_match_index: i64,
    pub match_count: i64,
    pub is_open: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowCommandHistoryEntryDto {
    pub id: String,
    pub command: String,
    pub recorded_at: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceWindowTabKindDto {
    Terminal,
    Desktop,
    Launcher,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceWindowTabStatusDto {
    Idle,
    Connecting,
    Connected,
    Reconnecting,
    Degraded,
    Disconnected,
    Error,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkspaceWindowTabTransferStateDto {
    Idle,
    Transferring,
    FailedRecovering,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWindowTerminalTabDto {
    pub id: i64,
    pub node_id: String,
    pub node_name: String,
    pub node_ip: String,
    pub protocol: Option<ConnectionProtocol>,
    pub kind: Option<WorkspaceWindowTabKindDto>,
    pub terminal_session_id: Option<String>,
    pub runtime_session_id: Option<String>,
    pub status: Option<WorkspaceWindowTabStatusDto>,
    pub error_message: Option<String>,
    pub cwd_path: Option<String>,
    pub home_path: Option<String>,
    pub last_health_check_at: Option<i64>,
    pub last_connected_at: Option<i64>,
    pub recovery_attempts: Option<i64>,
    pub search: Option<WorkspaceWindowSearchStateDto>,
    pub command_history: Option<Vec<WorkspaceWindowCommandHistoryEntryDto>>,
    pub ui_paused: Option<bool>,
    pub viewer_attached: Option<bool>,
    pub transfer_state: Option<WorkspaceWindowTabTransferStateDto>,
    pub transfer_intent_id: Option<String>,
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        WorkspaceWindowIntentCreateRequest, WorkspaceWindowIntentKind,
        WorkspaceWindowLaunchContextDto, WorkspaceWindowTerminalTabDto,
        WorkspaceWindowTabKindDto, WorkspaceWindowTabStatusDto,
        WorkspaceWindowTabTransferStateDto,
    };
    use crate::types::ConnectionProtocol;

    #[test]
    fn contract_workspace_window_intent_create_request_serializes_stably() {
        let request = WorkspaceWindowIntentCreateRequest {
            kind: WorkspaceWindowIntentKind::TransferTerminalTab,
            payload: json!({
                "tabId": 7,
                "wasActive": true
            }),
            preferred_title: Some("Ops Terminal".to_string()),
        };

        let encoded =
            serde_json::to_value(request).expect("workspace intent request should encode");

        assert_eq!(encoded["kind"], json!("transferTerminalTab"));
        assert_eq!(encoded["payload"]["tabId"], json!(7));
        assert_eq!(encoded["preferredTitle"], json!("Ops Terminal"));
    }

    #[test]
    fn contract_workspace_window_launch_context_deserializes_transfer_variant() {
        let raw = json!({
            "kind": "transferExistingTerminal",
            "transferId": "transfer-1"
        });

        let decoded: WorkspaceWindowLaunchContextDto =
            serde_json::from_value(raw).expect("launch context should decode");

        match decoded {
            WorkspaceWindowLaunchContextDto::TransferExistingTerminal { transfer_id } => {
                assert_eq!(transfer_id, "transfer-1");
            }
            other => panic!("expected transferExistingTerminal, got {other:?}"),
        }
    }

    #[test]
    fn contract_workspace_window_terminal_tab_serializes_optional_runtime_fields() {
        let tab = WorkspaceWindowTerminalTabDto {
            id: 11,
            node_id: "node-1".to_string(),
            node_name: "DB".to_string(),
            node_ip: "10.0.0.8".to_string(),
            protocol: Some(ConnectionProtocol::Ssh),
            kind: Some(WorkspaceWindowTabKindDto::Terminal),
            terminal_session_id: Some("term-1".to_string()),
            runtime_session_id: None,
            status: Some(WorkspaceWindowTabStatusDto::Connected),
            error_message: None,
            cwd_path: Some("/srv/app".to_string()),
            home_path: Some("/home/demo".to_string()),
            last_health_check_at: Some(100),
            last_connected_at: Some(90),
            recovery_attempts: Some(1),
            search: None,
            command_history: None,
            ui_paused: Some(false),
            viewer_attached: Some(false),
            transfer_state: Some(WorkspaceWindowTabTransferStateDto::Idle),
            transfer_intent_id: None,
        };

        let encoded = serde_json::to_value(tab).expect("terminal tab should encode");

        assert_eq!(encoded["id"], json!(11));
        assert_eq!(encoded["protocol"], json!("ssh"));
        assert_eq!(encoded["kind"], json!("terminal"));
        assert_eq!(encoded["status"], json!("connected"));
        assert_eq!(encoded["cwdPath"], json!("/srv/app"));
        assert_eq!(encoded["transferState"], json!("idle"));
    }
}
