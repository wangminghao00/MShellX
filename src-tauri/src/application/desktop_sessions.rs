use crate::errors::Result;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopFrameChannel, DesktopPerformanceProfile,
    DesktopSessionSnapshot,
};
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustApprovalRecord};
use crate::types::{
    DesktopRouteProbeResult, DesktopTransferDirection, DesktopTransferFileRequest,
    DesktopTransferFileResult,
};

use super::{DesktopConnectRequest, RuntimeSessionsApplicationService};
use crate::core::runtime_session::{RuntimeSessionDescriptor, RuntimeSessionRegistry};

#[derive(Clone)]
pub struct DesktopSessionsApplicationService {
    runtime_sessions: RuntimeSessionsApplicationService,
    registry: RuntimeSessionRegistry,
}

impl DesktopSessionsApplicationService {
    #[must_use]
    pub fn new(
        runtime_sessions: RuntimeSessionsApplicationService,
        registry: RuntimeSessionRegistry,
    ) -> Self {
        Self {
            runtime_sessions,
            registry,
        }
    }

    pub async fn open(&self, request: DesktopConnectRequest) -> Result<RuntimeSessionDescriptor> {
        self.runtime_sessions.open_desktop(request).await
    }

    pub async fn attach_viewer(
        &self,
        session_id: &str,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .attach_viewer(control_channel, frame_channel)
            .await
    }

    pub async fn detach_viewer(&self, session_id: &str) -> Result<()> {
        self.registry.desktop(session_id)?.detach_viewer().await
    }

    pub async fn send_pointer(&self, session_id: &str, x: u16, y: u16, buttons: u8) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .send_pointer(x, y, buttons)
            .await
    }

    pub async fn send_key(&self, session_id: &str, key: &str, down: bool) -> Result<()> {
        self.registry.desktop(session_id)?.send_key(key, down).await
    }

    pub async fn set_clipboard(&self, session_id: &str, text: Option<String>) -> Result<()> {
        self.registry.desktop(session_id)?.set_clipboard(text).await
    }

    pub async fn resize(&self, session_id: &str, width: u16, height: u16) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .resize(width, height)
            .await
    }

    pub async fn refresh(&self, session_id: &str, full: bool) -> Result<()> {
        self.registry.desktop(session_id)?.refresh(full).await
    }

    pub async fn set_fullscreen(&self, session_id: &str, fullscreen: bool) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .set_fullscreen(fullscreen)
            .await
    }

    pub async fn set_display_paused(&self, session_id: &str, paused: bool) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .set_display_paused(paused)
            .await
    }

    pub async fn set_profile(
        &self,
        session_id: &str,
        profile: DesktopPerformanceProfile,
    ) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .set_profile(profile)
            .await
    }

    pub async fn set_target_fps(&self, session_id: &str, target_fps: u16) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .set_target_fps(target_fps)
            .await
    }

    pub async fn configure_bandwidth(
        &self,
        session_id: &str,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .configure_bandwidth(bandwidth_mode, bandwidth_limit_kib)
            .await
    }

    pub async fn report_viewer_stats(
        &self,
        session_id: &str,
        queue_depth: u32,
        dropped_frames: u64,
    ) -> Result<()> {
        self.registry
            .desktop(session_id)?
            .report_viewer_stats(queue_depth, dropped_frames)
            .await
    }

    pub async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        self.registry.desktop(session_id)?.snapshot().await
    }

    pub async fn reconnect_now(&self, session_id: &str) -> Result<RuntimeSessionDescriptor> {
        self.runtime_sessions.reconnect(session_id).await
    }

    pub async fn route_probe(&self, session_id: &str) -> Result<DesktopRouteProbeResult> {
        let snapshot = self.registry.desktop(session_id)?.snapshot().await?;
        Ok(DesktopRouteProbeResult {
            session_id: session_id.to_string(),
            state: snapshot.state,
            route_label: snapshot.metadata.route_label,
            route_kind: snapshot.transport.route_kind,
            route_switch_count: snapshot.transport.route_switch_count,
            rtt_ms: snapshot.transport.rtt_ms,
            jitter_ms: snapshot.transport.jitter_ms,
            loss_pct: snapshot.transport.loss_pct,
            fec_recover_count: snapshot.transport.fec_recover_count,
        })
    }

    pub async fn transfer_file(
        &self,
        request: DesktopTransferFileRequest,
    ) -> Result<DesktopTransferFileResult> {
        let transfer_session_id = request
            .side_channel_session_id
            .as_ref()
            .filter(|value| !value.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| request.session_id.clone());
        let remote_fs = self.registry.remote_fs(&transfer_session_id)?;
        match request.direction {
            DesktopTransferDirection::Upload => {
                remote_fs
                    .upload(&request.local_path, &request.remote_path, None)
                    .await?
            }
            DesktopTransferDirection::Download => {
                remote_fs
                    .download(&request.remote_path, &request.local_path, None)
                    .await?
            }
        }

        let same_session_route = transfer_session_id == request.session_id;
        Ok(DesktopTransferFileResult {
            session_id: request.session_id,
            transfer_session_id: transfer_session_id.clone(),
            direction: request.direction,
            route: if same_session_route {
                "same-session-remote-fs".to_string()
            } else {
                "side-channel-remote-fs".to_string()
            },
        })
    }

    pub async fn approve_vnc_certificate(&self, session_id: &str) -> Result<()> {
        self.registry
            .desktop_security(session_id)?
            .approve_certificate()
            .await
    }

    pub async fn list_vnc_certificates(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncTrustApprovalRecord>> {
        self.registry
            .desktop_security(session_id)?
            .list_certificates()
            .await
    }

    pub async fn revoke_vnc_certificate(
        &self,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        self.registry
            .desktop_security(session_id)?
            .revoke_certificate(fingerprint_sha256)
            .await
    }

    pub async fn import_vnc_custom_ca(
        &self,
        session_id: &str,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.registry
            .desktop_security(session_id)?
            .import_custom_ca(display_name, certificate_bytes)
            .await
    }

    pub async fn list_vnc_custom_cas(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.registry
            .desktop_security(session_id)?
            .list_custom_cas()
            .await
    }

    pub async fn revoke_vnc_custom_ca(
        &self,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        self.registry
            .desktop_security(session_id)?
            .revoke_custom_ca(fingerprint_sha256)
            .await
    }
}
