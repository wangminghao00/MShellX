use async_trait::async_trait;
use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::infrastructure::desktop_realtime::DesktopRealtimeSender;
use crate::protocols::shared::desktop::{DesktopCompanionState, DesktopSessionSnapshot};
use crate::services::{RdpClient, VncClient};
use crate::types::{
    ConnectionProtocol, DesktopBandwidthModeRequest, DesktopClipboardRequest,
    DesktopDisplayPauseRequest, DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest,
    DesktopProfileRequest, DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest,
    DesktopTargetFpsRequest, DesktopViewerStatsRequest,
};

#[async_trait]
pub trait DesktopRuntimeBackend: Send + Sync {
    async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()>;
    async fn attach_viewer(&self, session_id: &str, sender: DesktopRealtimeSender) -> Result<()>;
    async fn detach_viewer(&self, session_id: &str) -> Result<()>;
    async fn send_pointer(&self, app: &AppHandle, request: DesktopPointerRequest) -> Result<()>;
    async fn send_key(&self, app: &AppHandle, request: DesktopKeyRequest) -> Result<()>;
    async fn set_clipboard(&self, app: &AppHandle, request: DesktopClipboardRequest) -> Result<()>;
    async fn resize(&self, app: &AppHandle, request: DesktopResizeRequest) -> Result<()>;
    async fn refresh(&self, app: &AppHandle, request: DesktopRefreshRequest) -> Result<()>;
    async fn set_fullscreen(
        &self,
        app: &AppHandle,
        request: DesktopFullscreenRequest,
    ) -> Result<()>;
    async fn set_display_paused(
        &self,
        app: &AppHandle,
        request: DesktopDisplayPauseRequest,
    ) -> Result<()>;
    async fn set_profile(&self, request: DesktopProfileRequest) -> Result<()>;
    async fn set_target_fps(&self, app: &AppHandle, request: DesktopTargetFpsRequest)
        -> Result<()>;
    async fn configure_bandwidth(
        &self,
        app: &AppHandle,
        request: DesktopBandwidthModeRequest,
    ) -> Result<()>;
    async fn report_viewer_stats(&self, request: DesktopViewerStatsRequest) -> Result<()>;
    async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot>;
    async fn reconnect(&self, app: &AppHandle, request: DesktopReconnectRequest) -> Result<()>;
    async fn push_companion(
        &self,
        session_id: &str,
        companion: DesktopCompanionState,
    ) -> Result<()>;
}

#[async_trait]
impl DesktopRuntimeBackend for RdpClient {
    async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        RdpClient::close_session(self, app, session_id).await
    }

    async fn attach_viewer(&self, session_id: &str, sender: DesktopRealtimeSender) -> Result<()> {
        RdpClient::attach_viewer(self, session_id, sender).await
    }

    async fn detach_viewer(&self, session_id: &str) -> Result<()> {
        RdpClient::detach_viewer(self, session_id).await
    }

    async fn send_pointer(&self, app: &AppHandle, request: DesktopPointerRequest) -> Result<()> {
        RdpClient::send_pointer(
            self,
            app,
            &request.session_id,
            request.x,
            request.y,
            request.buttons,
        )
        .await
    }

    async fn send_key(&self, app: &AppHandle, request: DesktopKeyRequest) -> Result<()> {
        RdpClient::send_key(self, app, &request.session_id, &request.key, request.down).await
    }

    async fn set_clipboard(&self, app: &AppHandle, request: DesktopClipboardRequest) -> Result<()> {
        RdpClient::set_clipboard(self, app, &request.session_id, request.text).await
    }

    async fn resize(&self, app: &AppHandle, request: DesktopResizeRequest) -> Result<()> {
        RdpClient::resize(
            self,
            app,
            &request.session_id,
            request.width,
            request.height,
        )
        .await
    }

    async fn refresh(&self, app: &AppHandle, request: DesktopRefreshRequest) -> Result<()> {
        RdpClient::refresh(self, app, &request.session_id).await
    }

    async fn set_fullscreen(
        &self,
        app: &AppHandle,
        request: DesktopFullscreenRequest,
    ) -> Result<()> {
        RdpClient::set_fullscreen(self, app, &request.session_id, request.fullscreen).await
    }

    async fn set_display_paused(
        &self,
        app: &AppHandle,
        request: DesktopDisplayPauseRequest,
    ) -> Result<()> {
        RdpClient::set_display_paused(self, app, &request.session_id, request.paused).await
    }

    async fn set_profile(&self, request: DesktopProfileRequest) -> Result<()> {
        RdpClient::set_profile(self, &request.session_id, request.profile).await
    }

    async fn set_target_fps(
        &self,
        app: &AppHandle,
        request: DesktopTargetFpsRequest,
    ) -> Result<()> {
        RdpClient::set_target_fps(self, app, &request.session_id, request.target_fps).await
    }

    async fn configure_bandwidth(
        &self,
        app: &AppHandle,
        request: DesktopBandwidthModeRequest,
    ) -> Result<()> {
        RdpClient::configure_bandwidth(
            self,
            app,
            &request.session_id,
            request.bandwidth_mode,
            request.bandwidth_limit_kib.unwrap_or(0),
        )
        .await
    }

    async fn report_viewer_stats(&self, request: DesktopViewerStatsRequest) -> Result<()> {
        RdpClient::report_viewer_stats(
            self,
            &request.session_id,
            request.queued_records,
            request.dropped_records,
            request.renderer_backend,
        )
        .await
    }

    async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        RdpClient::get_session_snapshot(self, session_id).await
    }

    async fn reconnect(&self, app: &AppHandle, request: DesktopReconnectRequest) -> Result<()> {
        RdpClient::reconnect(self, app, &request.session_id).await
    }

    async fn push_companion(
        &self,
        session_id: &str,
        companion: DesktopCompanionState,
    ) -> Result<()> {
        RdpClient::push_viewer_companion(self, session_id, companion).await
    }
}

#[async_trait]
impl DesktopRuntimeBackend for VncClient {
    async fn close_session(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        VncClient::close_session(self, app, session_id).await
    }

    async fn attach_viewer(&self, session_id: &str, sender: DesktopRealtimeSender) -> Result<()> {
        VncClient::attach_viewer(self, session_id, sender).await
    }

    async fn detach_viewer(&self, session_id: &str) -> Result<()> {
        VncClient::detach_viewer(self, session_id).await
    }

    async fn send_pointer(&self, app: &AppHandle, request: DesktopPointerRequest) -> Result<()> {
        VncClient::send_pointer(
            self,
            app,
            &request.session_id,
            request.x,
            request.y,
            request.buttons,
        )
        .await
    }

    async fn send_key(&self, app: &AppHandle, request: DesktopKeyRequest) -> Result<()> {
        VncClient::send_key(self, app, &request.session_id, &request.key, request.down).await
    }

    async fn set_clipboard(&self, app: &AppHandle, request: DesktopClipboardRequest) -> Result<()> {
        VncClient::set_clipboard(self, app, &request.session_id, request.text).await
    }

    async fn resize(&self, app: &AppHandle, request: DesktopResizeRequest) -> Result<()> {
        VncClient::resize(
            self,
            app,
            &request.session_id,
            request.width,
            request.height,
        )
        .await
    }

    async fn refresh(&self, app: &AppHandle, request: DesktopRefreshRequest) -> Result<()> {
        VncClient::refresh(
            self,
            app,
            &request.session_id,
            request.full.unwrap_or(false),
        )
        .await
    }

    async fn set_fullscreen(
        &self,
        app: &AppHandle,
        request: DesktopFullscreenRequest,
    ) -> Result<()> {
        VncClient::set_fullscreen(self, app, &request.session_id, request.fullscreen).await
    }

    async fn set_display_paused(
        &self,
        app: &AppHandle,
        request: DesktopDisplayPauseRequest,
    ) -> Result<()> {
        VncClient::set_display_paused(self, app, &request.session_id, request.paused).await
    }

    async fn set_profile(&self, request: DesktopProfileRequest) -> Result<()> {
        VncClient::set_profile(self, &request.session_id, request.profile).await
    }

    async fn set_target_fps(
        &self,
        app: &AppHandle,
        request: DesktopTargetFpsRequest,
    ) -> Result<()> {
        VncClient::set_target_fps(self, app, &request.session_id, request.target_fps).await
    }

    async fn configure_bandwidth(
        &self,
        app: &AppHandle,
        request: DesktopBandwidthModeRequest,
    ) -> Result<()> {
        VncClient::configure_bandwidth(
            self,
            app,
            &request.session_id,
            request.bandwidth_mode,
            request.bandwidth_limit_kib.unwrap_or(0),
        )
        .await
    }

    async fn report_viewer_stats(&self, request: DesktopViewerStatsRequest) -> Result<()> {
        VncClient::report_viewer_stats(
            self,
            &request.session_id,
            request.queued_records,
            request.dropped_records,
            request.renderer_backend,
        )
        .await
    }

    async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        VncClient::get_session_snapshot(self, session_id).await
    }

    async fn reconnect(&self, app: &AppHandle, request: DesktopReconnectRequest) -> Result<()> {
        VncClient::reconnect(self, app, &request.session_id).await
    }

    async fn push_companion(
        &self,
        session_id: &str,
        companion: DesktopCompanionState,
    ) -> Result<()> {
        VncClient::push_viewer_companion(self, session_id, companion).await
    }
}

pub fn unsupported_desktop_protocol(protocol: ConnectionProtocol) -> AppError {
    AppError::Other(format!("Unsupported desktop window protocol: {protocol:?}"))
}
