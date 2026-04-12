use serde::{Deserialize, Serialize};

use super::ConnectionProtocol;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum ConnectionCapability {
    Terminal,
    Desktop,
    RemoteExec,
    RemoteFs,
    PortForward,
    StrictRemoteIdentity,
    Proxy,
    Retry,
    Keepalive,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolCapabilityStateDto {
    pub capability: ConnectionCapability,
    pub declared: bool,
    pub configurable: bool,
    pub executable: bool,
    pub observable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolCapabilityRegistryItemDto {
    pub protocol: ConnectionProtocol,
    pub capabilities: Vec<ProtocolCapabilityStateDto>,
}
