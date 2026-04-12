use std::collections::BTreeMap;

use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::infrastructure::desktop_realtime::DesktopRealtimeSender;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopCompanionState, DesktopPerformanceProfile,
    DesktopViewerControlEventV2, runtime_error_args,
};

use super::local_runtime::RdpLocalRuntimeCommand;
use super::runtime::RdpInputEvent;
use super::RdpClient;

impl RdpClient {
    pub async fn attach_viewer(
        &self,
        session_id: &str,
        sender: DesktopRealtimeSender,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        self.viewers
            .attach(session_id.to_string(), session.clone(), sender);
        session.update_viewer_attached(true).await;
        let snapshot = session.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::snapshot(snapshot))?;
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_runtime_command(session_id, RdpLocalRuntimeCommand::Refresh);
        }
        Ok(())
    }

    pub async fn detach_viewer(&self, session_id: &str) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        session.update_viewer_attached(false).await;
        self.viewers.detach(session_id);
        Ok(())
    }

    pub async fn set_profile(
        &self,
        session_id: &str,
        profile: DesktopPerformanceProfile,
    ) -> Result<()> {
        let current_request = self.request(session_id)?;
        let mut request = current_request.clone();
        apply_profile_to_rdp_request(&mut request, profile);
        if current_request.profile == request.profile
            && current_request.target_fps == request.target_fps
            && current_request.bandwidth_mode == request.bandwidth_mode
            && current_request.bandwidth_limit_kib == request.bandwidth_limit_kib
        {
            return Ok(());
        }
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_profile(profile).await;
        session.update_target_fps(request.target_fps).await;
        session.update_bandwidth_mode(request.bandwidth_mode).await;
        session
            .update_bandwidth_limit_kib(request.bandwidth_limit_kib)
            .await;
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some("desktop.status.profileSet".to_string()),
                Some(runtime_error_args(&[(
                    "profile",
                    profile.label().to_string(),
                )])),
            )
            .await;
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_runtime_command(
                session_id,
                RdpLocalRuntimeCommand::UpdateRequest(request.clone()),
            );
            let _ = self.send_runtime_command(session_id, RdpLocalRuntimeCommand::Refresh);
        }
        Ok(())
    }

    pub async fn report_viewer_stats(
        &self,
        session_id: &str,
        queue_depth: u32,
        dropped_frames: u64,
        renderer_backend: Option<String>,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        let _ = session
            .sync_frontend_viewer_metrics(queue_depth, dropped_frames, renderer_backend)
            .await;
        if self.viewers.is_attached(session_id) {
            let _ = self.push_viewer_metrics(session_id).await;
        }
        Ok(())
    }

    pub(crate) async fn push_viewer_status(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        self.push_viewer_status_with_args(session_id, message, None)
            .await
    }

    pub(crate) async fn push_viewer_status_with_args(
        &self,
        session_id: &str,
        message: Option<String>,
        message_args: Option<BTreeMap<String, String>>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::status_with_args(snapshot, message, message_args),
        )
    }

    pub(crate) async fn push_viewer_clipboard(
        &self,
        session_id: &str,
        text: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::clipboard(snapshot, text),
        )
    }

    pub(crate) async fn push_viewer_metrics(&self, session_id: &str) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::metrics(snapshot))
    }

    pub(crate) async fn push_viewer_runtime_state(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        self.push_viewer_runtime_state_with_args(session_id, message, None)
            .await
    }

    pub(crate) async fn push_viewer_runtime_state_with_args(
        &self,
        session_id: &str,
        message: Option<String>,
        message_args: Option<BTreeMap<String, String>>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state_with_args(snapshot, message, message_args),
        )
    }

    pub(crate) async fn push_viewer_companion(
        &self,
        session_id: &str,
        companion: DesktopCompanionState,
    ) -> Result<()> {
        let mut snapshot = self.sessions.get(session_id)?.snapshot().await;
        snapshot.companion = companion;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::companion(snapshot))
    }

    pub(crate) fn send_runtime_command(
        &self,
        session_id: &str,
        command: RdpLocalRuntimeCommand,
    ) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .runtime_tx
            .send(command)
            .map_err(|_| AppError::Other("RDP runtime command channel closed".to_string()))
    }

    pub async fn send_pointer(
        &self,
        _app: &AppHandle,
        session_id: &str,
        x: u16,
        y: u16,
        buttons: u8,
    ) -> Result<()> {
        if let Some(state) = self.runtime.get(session_id) {
            return state
                .input_tx
                .send(RdpInputEvent::Pointer { x, y, buttons })
                .map_err(|_| AppError::Other("RDP session input channel closed".to_string()));
        }
        self.sessions.get(session_id)?.mark_ignored_input().await;
        Ok(())
    }

    pub async fn send_key(
        &self,
        _app: &AppHandle,
        session_id: &str,
        key: &str,
        down: bool,
    ) -> Result<()> {
        if let Some(state) = self.runtime.get(session_id) {
            return state
                .input_tx
                .send(RdpInputEvent::Key {
                    key: key.to_string(),
                    down,
                })
                .map_err(|_| AppError::Other("RDP session input channel closed".to_string()));
        }
        self.sessions.get(session_id)?.mark_ignored_input().await;
        Ok(())
    }

    pub async fn set_clipboard(
        &self,
        _app: &AppHandle,
        session_id: &str,
        text: Option<String>,
    ) -> Result<()> {
        if let Some(state) = self.runtime.get(session_id) {
            return state
                .input_tx
                .send(RdpInputEvent::Clipboard { text })
                .map_err(|_| AppError::Other("RDP session input channel closed".to_string()));
        }
        let session = self.sessions.get(session_id)?;
        session.update_clipboard(text.clone()).await;
        session.mark_deferred_control().await;
        let _ = self.push_viewer_clipboard(session_id, text).await;
        let _ = self
            .push_viewer_status(
                session_id,
                Some("desktop.status.clipboardSynchronized".to_string()),
            )
            .await;
        Ok(())
    }

    pub async fn resize(
        &self,
        _app: &AppHandle,
        session_id: &str,
        width: u16,
        height: u16,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        request.width = width;
        request.height = height;
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_dimensions(width, height).await;
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_runtime_command(
                session_id,
                RdpLocalRuntimeCommand::UpdateRequest(request.clone()),
            );
            let _ = self.send_runtime_command(session_id, RdpLocalRuntimeCommand::Refresh);
        } else {
            session.mark_deferred_control().await;
        }
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some("desktop.status.resolutionChanged".to_string()),
                Some(runtime_error_args(&[
                    ("width", width.to_string()),
                    ("height", height.to_string()),
                ])),
            )
            .await;
        if let Some(state) = self.runtime.get(session_id) {
            let _ = state.input_tx.send(RdpInputEvent::Refresh);
        }
        Ok(())
    }

    pub async fn set_fullscreen(
        &self,
        _app: &AppHandle,
        session_id: &str,
        fullscreen: bool,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        request.fullscreen = fullscreen;
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_fullscreen(fullscreen).await;
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_runtime_command(session_id, RdpLocalRuntimeCommand::Refresh);
        } else {
            session.mark_deferred_control().await;
        }
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if fullscreen {
                    "desktop.status.fullscreenEnabled".to_string()
                } else {
                    "desktop.status.fullscreenDisabled".to_string()
                }),
            )
            .await;
        Ok(())
    }

    pub async fn refresh(&self, _app: &AppHandle, session_id: &str) -> Result<()> {
        if let Some(state) = self.runtime.get(session_id) {
            return state
                .input_tx
                .send(RdpInputEvent::Refresh)
                .map_err(|_| AppError::Other("RDP session input channel closed".to_string()));
        }
        self.sessions.get(session_id)?.mark_ignored_input().await;
        Ok(())
    }

    pub async fn set_display_paused(
        &self,
        _app: &AppHandle,
        session_id: &str,
        paused: bool,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        session.update_display_paused(paused).await;

        if let Some(state) = self.runtime.get(session_id) {
            state
                .input_tx
                .send(RdpInputEvent::Pause { paused })
                .map_err(|_| AppError::Other("RDP session input channel closed".to_string()))?;
        }
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if paused {
                    "desktop.status.rdpDisplayPaused".to_string()
                } else {
                    "desktop.status.rdpDisplayResumed".to_string()
                }),
            )
            .await;
        Ok(())
    }

    pub async fn set_target_fps(
        &self,
        _app: &AppHandle,
        session_id: &str,
        target_fps: u16,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        if request.target_fps == target_fps {
            return Ok(());
        }
        request.target_fps = target_fps;
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_target_fps(target_fps).await;
        if self.runtime.get(session_id).is_some() {
            let _ = self
                .send_runtime_command(session_id, RdpLocalRuntimeCommand::UpdateRequest(request));
        }
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some("desktop.status.rdpTargetFpsUpdated".to_string()),
                Some(runtime_error_args(&[(
                    "targetFps",
                    target_fps.to_string(),
                )])),
            )
            .await;
        Ok(())
    }

    pub async fn set_bandwidth_limit_kib(
        &self,
        app: &AppHandle,
        session_id: &str,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.configure_bandwidth(
            app,
            session_id,
            if bandwidth_limit_kib == 0 {
                DesktopBandwidthMode::Unlimited
            } else {
                DesktopBandwidthMode::Manual
            },
            bandwidth_limit_kib,
        )
        .await
    }

    pub async fn configure_bandwidth(
        &self,
        _app: &AppHandle,
        session_id: &str,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        request.bandwidth_mode = bandwidth_mode;
        request.bandwidth_limit_kib = if matches!(bandwidth_mode, DesktopBandwidthMode::Manual) {
            bandwidth_limit_kib
        } else {
            0
        };
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        session.update_bandwidth_mode(bandwidth_mode).await;
        session
            .update_bandwidth_limit_kib(if matches!(bandwidth_mode, DesktopBandwidthMode::Manual) {
                bandwidth_limit_kib
            } else {
                0
            })
            .await;
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some(match bandwidth_mode {
                    DesktopBandwidthMode::Unlimited => {
                        "desktop.status.rdpBandwidthUnlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "desktop.status.rdpBandwidthAuto".to_string()
                    }
                    DesktopBandwidthMode::Manual => "desktop.status.rdpBandwidthManual".to_string(),
                }),
                if matches!(bandwidth_mode, DesktopBandwidthMode::Manual) {
                    Some(runtime_error_args(&[(
                        "limitKib",
                        bandwidth_limit_kib.to_string(),
                    )]))
                } else {
                    None
                },
            )
            .await;
        Ok(())
    }
}

fn apply_profile_to_rdp_request(
    request: &mut crate::protocols::shared::desktop::DesktopConnectionRequest,
    profile: DesktopPerformanceProfile,
) {
    request.profile = profile;
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            request.target_fps = 60;
            request.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.bandwidth_limit_kib = 0;
        }
        DesktopPerformanceProfile::Qhd60 => {
            request.target_fps = 60;
            request.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.bandwidth_limit_kib = 0;
        }
        DesktopPerformanceProfile::WanBalanced => {
            request.target_fps = 30;
            request.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.bandwidth_limit_kib = 0;
        }
    }
}
