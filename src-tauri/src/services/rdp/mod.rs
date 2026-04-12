mod control;
mod input_map;
mod local_runtime;
mod probe;
mod runtime;
mod runtime_compatibility;
mod runtime_connection;
mod session;
mod transport;

use std::sync::Arc;

use dashmap::DashMap;

use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopConnectionRequest, DesktopSessionRegistry, DesktopSupervisor,
};

use self::probe::RdpProbeResult;
use self::runtime::RdpSessionState;

#[derive(Debug, Clone)]
pub struct RdpSessionInfo {
    pub session_id: String,
}

#[derive(Debug, Clone, Default)]
pub struct RdpClient {
    sessions: DesktopSessionRegistry,
    requests: Arc<DashMap<String, DesktopConnectionRequest>>,
    probes: Arc<DashMap<String, RdpProbeResult>>,
    runtime: Arc<DashMap<String, RdpSessionState>>,
    supervisor: DesktopSupervisor,
    viewers: DesktopRealtimeSessionHub,
}

impl RdpClient {
    pub fn new(viewers: DesktopRealtimeSessionHub) -> Self {
        Self {
            sessions: DesktopSessionRegistry::default(),
            requests: Arc::new(DashMap::new()),
            probes: Arc::new(DashMap::new()),
            runtime: Arc::new(DashMap::new()),
            supervisor: DesktopSupervisor::default(),
            viewers,
        }
    }
}
