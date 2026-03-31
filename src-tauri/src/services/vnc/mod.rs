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
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};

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
use crate::utils;

const INTERACTIVE_DRAG_WINDOW_MS: u64 = 120;

#[derive(Debug, Default)]
struct VncInteractionState {
    last_pointer_event_at_ms: AtomicU64,
    last_pointer_buttons: AtomicU8,
    coalesced_pointer_moves: AtomicU64,
    deferred_recovery_frame: AtomicBool,
    deferred_recovery_at_ms: AtomicU64,
    full_frames_during_drag: AtomicU64,
}

impl VncInteractionState {
    fn note_pointer_event(&self, buttons: u8) {
        self.last_pointer_event_at_ms
            .store(utils::unix_timestamp_ms(), Ordering::Relaxed);
        self.last_pointer_buttons.store(buttons, Ordering::Relaxed);
    }

    fn is_interactive_drag_active(&self) -> bool {
        let last_buttons = self.last_pointer_buttons.load(Ordering::Relaxed);
        if last_buttons == 0 {
            return false;
        }
        let now = utils::unix_timestamp_ms();
        let last_at = self.last_pointer_event_at_ms.load(Ordering::Relaxed);
        now.saturating_sub(last_at) <= INTERACTIVE_DRAG_WINDOW_MS
    }

    fn record_coalesced_pointer_moves(&self, count: u64) {
        if count == 0 {
            return;
        }
        self.coalesced_pointer_moves
            .fetch_add(count, Ordering::Relaxed);
    }

    fn defer_recovery_frame(&self) {
        self.deferred_recovery_frame.store(true, Ordering::Relaxed);
        self.deferred_recovery_at_ms
            .store(utils::unix_timestamp_ms(), Ordering::Relaxed);
    }

    fn take_deferred_recovery_frame_if_ready(&self) -> bool {
        if !self.deferred_recovery_frame.load(Ordering::Relaxed) {
            return false;
        }
        if self.is_interactive_drag_active() {
            return false;
        }
        let now = utils::unix_timestamp_ms();
        let deferred_at = self.deferred_recovery_at_ms.load(Ordering::Relaxed);
        if now.saturating_sub(deferred_at) < INTERACTIVE_DRAG_WINDOW_MS {
            return false;
        }
        self.deferred_recovery_frame
            .swap(false, Ordering::Relaxed)
    }

    fn note_full_frame_during_drag(&self) {
        self.full_frames_during_drag
            .fetch_add(1, Ordering::Relaxed);
    }
}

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
    Resize {
        width: u16,
        height: u16,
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
    interaction: Arc<VncInteractionState>,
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
