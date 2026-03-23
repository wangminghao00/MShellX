use async_trait::async_trait;

use crate::core::runtime_session::{
    DesktopSecurityPort, DesktopSessionPort, RuntimeSessionControlPort,
};
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopFrameChannel, DesktopPerformanceProfile,
    DesktopSessionSnapshot,
};
use crate::services::{
    RdpClient, VncClient, VncCustomCaCertificateRecord, VncTrustApprovalRecord,
};

#[derive(Clone)]
pub struct RdpSessionAdapter {
    session_id: String,
    client: RdpClient,
    realtime: WebSocketService,
}

impl RdpSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: RdpClient, realtime: WebSocketService) -> Self {
        Self {
            session_id,
            client,
            realtime,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for RdpSessionAdapter {
    async fn close(&self) -> Result<()> {
        self.client
            .close_session(&self.realtime.app_handle()?, &self.session_id)
            .await
    }

    async fn reconnect(&self) -> Result<()> {
        self.client
            .reconnect(&self.realtime.app_handle()?, &self.session_id)
            .await
    }
}

#[async_trait]
impl DesktopSessionPort for RdpSessionAdapter {
    async fn attach_viewer(
        &self,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        self.client
            .attach_viewer(&self.session_id, control_channel, frame_channel)
            .await
    }

    async fn detach_viewer(&self) -> Result<()> {
        self.client.detach_viewer(&self.session_id).await
    }

    async fn send_pointer(&self, x: u16, y: u16, buttons: u8) -> Result<()> {
        self.client
            .send_pointer(
                &self.realtime.app_handle()?,
                &self.session_id,
                x,
                y,
                buttons,
            )
            .await
    }

    async fn send_key(&self, key: &str, down: bool) -> Result<()> {
        self.client
            .send_key(&self.realtime.app_handle()?, &self.session_id, key, down)
            .await
    }

    async fn set_clipboard(&self, text: Option<String>) -> Result<()> {
        self.client
            .set_clipboard(&self.realtime.app_handle()?, &self.session_id, text)
            .await
    }

    async fn resize(&self, width: u16, height: u16) -> Result<()> {
        self.client
            .resize(
                &self.realtime.app_handle()?,
                &self.session_id,
                width,
                height,
            )
            .await
    }

    async fn refresh(&self, _full: bool) -> Result<()> {
        self.client
            .refresh(&self.realtime.app_handle()?, &self.session_id)
            .await
    }

    async fn set_fullscreen(&self, fullscreen: bool) -> Result<()> {
        self.client
            .set_fullscreen(&self.realtime.app_handle()?, &self.session_id, fullscreen)
            .await
    }

    async fn set_display_paused(&self, paused: bool) -> Result<()> {
        self.client
            .set_display_paused(&self.realtime.app_handle()?, &self.session_id, paused)
            .await
    }

    async fn set_profile(&self, profile: DesktopPerformanceProfile) -> Result<()> {
        self.client.set_profile(&self.session_id, profile).await
    }

    async fn set_target_fps(&self, target_fps: u16) -> Result<()> {
        self.client
            .set_target_fps(&self.realtime.app_handle()?, &self.session_id, target_fps)
            .await
    }

    async fn configure_bandwidth(
        &self,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.client
            .configure_bandwidth(
                &self.realtime.app_handle()?,
                &self.session_id,
                bandwidth_mode,
                bandwidth_limit_kib,
            )
            .await
    }

    async fn report_viewer_stats(&self, queue_depth: u32, dropped_frames: u64) -> Result<()> {
        self.client
            .report_viewer_stats(&self.session_id, queue_depth, dropped_frames)
            .await
    }

    async fn snapshot(&self) -> Result<DesktopSessionSnapshot> {
        self.client.get_session_snapshot(&self.session_id).await
    }
}

#[derive(Clone)]
pub struct VncSessionAdapter {
    session_id: String,
    client: VncClient,
    realtime: WebSocketService,
}

impl VncSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: VncClient, realtime: WebSocketService) -> Self {
        Self {
            session_id,
            client,
            realtime,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for VncSessionAdapter {
    async fn close(&self) -> Result<()> {
        self.client
            .close_session(&self.realtime.app_handle()?, &self.session_id)
            .await
    }

    async fn reconnect(&self) -> Result<()> {
        self.client
            .reconnect(&self.realtime.app_handle()?, &self.session_id)
            .await
    }
}

#[async_trait]
impl DesktopSessionPort for VncSessionAdapter {
    async fn attach_viewer(
        &self,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        self.client
            .attach_viewer(&self.session_id, control_channel, frame_channel)
            .await
    }

    async fn detach_viewer(&self) -> Result<()> {
        self.client.detach_viewer(&self.session_id).await
    }

    async fn send_pointer(&self, x: u16, y: u16, buttons: u8) -> Result<()> {
        self.client
            .send_pointer(
                &self.realtime.app_handle()?,
                &self.session_id,
                x,
                y,
                buttons,
            )
            .await
    }

    async fn send_key(&self, key: &str, down: bool) -> Result<()> {
        self.client
            .send_key(&self.realtime.app_handle()?, &self.session_id, key, down)
            .await
    }

    async fn set_clipboard(&self, text: Option<String>) -> Result<()> {
        self.client
            .set_clipboard(&self.realtime.app_handle()?, &self.session_id, text)
            .await
    }

    async fn resize(&self, width: u16, height: u16) -> Result<()> {
        self.client
            .resize(
                &self.realtime.app_handle()?,
                &self.session_id,
                width,
                height,
            )
            .await
    }

    async fn refresh(&self, full: bool) -> Result<()> {
        self.client
            .refresh(&self.realtime.app_handle()?, &self.session_id, full)
            .await
    }

    async fn set_fullscreen(&self, fullscreen: bool) -> Result<()> {
        self.client
            .set_fullscreen(&self.realtime.app_handle()?, &self.session_id, fullscreen)
            .await
    }

    async fn set_display_paused(&self, paused: bool) -> Result<()> {
        self.client
            .set_display_paused(&self.realtime.app_handle()?, &self.session_id, paused)
            .await
    }

    async fn set_profile(&self, profile: DesktopPerformanceProfile) -> Result<()> {
        self.client.set_profile(&self.session_id, profile).await
    }

    async fn set_target_fps(&self, target_fps: u16) -> Result<()> {
        self.client
            .set_target_fps(&self.realtime.app_handle()?, &self.session_id, target_fps)
            .await
    }

    async fn configure_bandwidth(
        &self,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.client
            .configure_bandwidth(
                &self.realtime.app_handle()?,
                &self.session_id,
                bandwidth_mode,
                bandwidth_limit_kib,
            )
            .await
    }

    async fn report_viewer_stats(&self, queue_depth: u32, dropped_frames: u64) -> Result<()> {
        self.client
            .report_viewer_stats(&self.session_id, queue_depth, dropped_frames)
            .await
    }

    async fn snapshot(&self) -> Result<DesktopSessionSnapshot> {
        self.client.get_session_snapshot(&self.session_id).await
    }
}

#[async_trait]
impl DesktopSecurityPort for VncSessionAdapter {
    async fn approve_certificate(&self) -> Result<()> {
        self.client
            .approve_certificate(&self.realtime.app_handle()?, &self.session_id)
            .await
    }

    async fn list_certificates(&self) -> Result<Vec<VncTrustApprovalRecord>> {
        self.client
            .list_certificate_approvals(&self.session_id)
            .await
    }

    async fn revoke_certificate(&self, fingerprint_sha256: &str) -> Result<()> {
        self.client
            .revoke_certificate(
                &self.realtime.app_handle()?,
                &self.session_id,
                fingerprint_sha256,
            )
            .await
    }

    async fn import_custom_ca(
        &self,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.client
            .import_custom_ca_certificate(
                &self.realtime.app_handle()?,
                &self.session_id,
                display_name,
                certificate_bytes,
            )
            .await
    }

    async fn list_custom_cas(&self) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.client
            .list_custom_ca_certificates(&self.session_id)
            .await
    }

    async fn revoke_custom_ca(&self, fingerprint_sha256: &str) -> Result<()> {
        self.client
            .revoke_custom_ca_certificate(
                &self.realtime.app_handle()?,
                &self.session_id,
                fingerprint_sha256,
            )
            .await
    }
}
