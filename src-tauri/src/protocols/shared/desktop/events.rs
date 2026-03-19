use tauri::AppHandle;

use super::session::DesktopEventSequence;
use super::{DesktopCapabilities, DesktopConnectionState, DesktopFramePatch, DesktopProtocol};

#[derive(Debug, Clone)]
pub struct DesktopEventPublisher {
    seq: DesktopEventSequence,
}

#[derive(Debug, Default)]
pub struct DesktopEventData {
    pub mime: Option<String>,
    pub data: Option<String>,
    pub width: Option<u16>,
    pub height: Option<u16>,
    pub message: Option<String>,
    pub clipboard: Option<String>,
    pub patches: Option<Vec<DesktopFramePatch>>,
    pub capabilities: Option<DesktopCapabilities>,
}

impl DesktopEventPublisher {
    pub fn new(_app: AppHandle) -> Self {
        Self {
            seq: DesktopEventSequence::default(),
        }
    }

    pub fn emit(
        &self,
        _session_id: &str,
        _protocol: DesktopProtocol,
        _kind: &'static str,
        _state: Option<DesktopConnectionState>,
        _data: DesktopEventData,
    ) -> u64 {
        let seq = self.seq.next();
        seq
    }
}
