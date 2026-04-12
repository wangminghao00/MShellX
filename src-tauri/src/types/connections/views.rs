use serde::{Deserialize, Serialize};

use super::{ConnectionNodeKind, ConnectionProtocol};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceConnectionTreeNode {
    pub id: String,
    pub name: String,
    pub kind: ConnectionNodeKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub protocol: Option<ConnectionProtocol>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub host: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub port: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    pub children: Vec<WorkspaceConnectionTreeNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentConnectionDto {
    pub id: String,
    pub name: String,
    pub protocol: ConnectionProtocol,
    pub host: String,
    pub port: i64,
    pub username: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortItemDto {
    pub path: String,
    pub display_name: String,
    pub port_type: String,
}
