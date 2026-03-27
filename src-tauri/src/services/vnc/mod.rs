mod bandwidth;
mod config;
mod control;
mod framebuffer;
mod protocol;
mod render;
mod runtime;
mod session;
#[cfg(test)]
mod tests;
mod transport;
mod trust;
mod trust_store;

use std::sync::Arc;
use std::sync::RwLock as StdRwLock;

use dashmap::DashMap;
use tokio::sync::mpsc;

use crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCursorMetadata, DesktopFailureKind, DesktopFrameRecordV2,
    DesktopRecoveryAction, DesktopSessionRegistry, DesktopSupervisor, VncCursorMode,
};
use self::framebuffer::VncFramebuffer;

#[cfg(test)]
use self::bandwidth::BandwidthLimiter;
#[cfg(test)]
use self::bandwidth::AUTO_BANDWIDTH_MIN_KIB_PER_SEC;
use self::config::VncSessionRequest;
#[cfg(test)]
use self::render::frame_request_period;
#[cfg(test)]
use self::runtime::{is_session_stalled, stall_check_period, stalled_session_message};
#[cfg(test)]
use self::transport::{connect_status_message, route_label};
#[cfg(test)]
use self::transport::{format_proxy_authority, socks5_reply_message};
pub use self::trust_store::{
    VncCustomCaCertificateRecord, VncTrustObservation, VncTrustStore, VncTrustTarget,
    VncTrustedFingerprintRecord,
};
use crate::protocols::shared::desktop::DesktopPerformanceProfile;
use crate::protocols::shared::desktop::VncPreferredEncoding;

#[derive(Debug, Clone)]
pub struct VncSessionInfo {
    pub session_id: String,
}

#[derive(Debug)]
enum VncInputEvent {
    Pointer {
        x: u16,
        y: u16,
        buttons: u8,
    },
    Key {
        key: String,
        down: bool,
    },
    Clipboard {
        text: Option<String>,
    },
    Refresh {
        full: bool,
    },
    Pause {
        paused: bool,
    },
    SetTargetFps {
        fps: u16,
    },
    ConfigureBandwidth {
        mode: DesktopBandwidthMode,
        kib_per_sec: u32,
    },
    ApplyProfile {
        profile: DesktopPerformanceProfile,
        preferred_encoding: VncPreferredEncoding,
        compression_level: u8,
        quality_level: u8,
    },
    Close,
}

#[derive(Debug, Clone)]
struct VncSessionState {
    run_id: String,
    input_tx: mpsc::UnboundedSender<VncInputEvent>,
    cursor_metadata: Arc<StdRwLock<Option<DesktopCursorMetadata>>>,
    cursor_shape_record: Arc<StdRwLock<Option<DesktopFrameRecordV2>>>,
    framebuffer: Arc<StdRwLock<VncFramebuffer>>,
    cursor_mode: VncCursorMode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum VncStartOutcome {
    Connected,
    Failed {
        kind: DesktopFailureKind,
        action_required: DesktopRecoveryAction,
    },
}

#[derive(Debug, Clone)]
pub struct VncClient {
    sessions: DesktopSessionRegistry,
    requests: Arc<DashMap<String, VncSessionRequest>>,
    runtime: Arc<DashMap<String, VncSessionState>>,
    trust: VncTrustStore,
    supervisor: DesktopSupervisor,
    viewers: DesktopRealtimeSessionHub,
}

impl VncClient {
    pub fn new(trust: VncTrustStore, viewers: DesktopRealtimeSessionHub) -> Self {
        Self {
            sessions: DesktopSessionRegistry::default(),
            requests: Arc::new(DashMap::new()),
            runtime: Arc::new(DashMap::new()),
            trust,
            supervisor: DesktopSupervisor::default(),
            viewers,
        }
    }
}
