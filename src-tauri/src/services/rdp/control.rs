use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopEventData, DesktopEventPublisher,
    DesktopFrameChannel, DesktopPerformanceProfile, DesktopProtocol, DesktopViewerControlEventV2,
    DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind, DesktopWorkerSessionConfig,
};

use super::runtime::RdpInputEvent;
use super::RdpClient;

impl RdpClient {
    pub async fn attach_viewer(
        &self,
        session_id: &str,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        self.viewers.attach(
            session_id.to_string(),
            session.clone(),
            control_channel,
            frame_channel,
        );
        session.update_viewer_attached(true).await;
        let snapshot = session.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::snapshot(snapshot))?;
        let _ = self.send_worker_envelope(
            session_id,
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, session_id)
                .with_message("viewer attached"),
        );
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_worker_envelope(
                session_id,
                DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Refresh, session_id)
                    .with_message("viewer refresh"),
            );
        }
        Ok(())
    }

    pub async fn detach_viewer(&self, session_id: &str) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        session.update_viewer_attached(false).await;
        let _ = self.send_worker_envelope(
            session_id,
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::DetachViewer, session_id)
                .with_message("viewer detached"),
        );
        self.viewers.detach(session_id);
        Ok(())
    }

    pub async fn set_profile(
        &self,
        session_id: &str,
        profile: DesktopPerformanceProfile,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        apply_profile_to_rdp_request(&mut request, profile);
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
            .push_viewer_status(
                session_id,
                Some(format!("Desktop profile set to {}", profile.label())),
            )
            .await;
        let _ = self.send_worker_envelope(
            session_id,
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::SetProfile, session_id)
                .with_message(format!("profile={}", profile.label())),
        );
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_worker_session_config(session_id, &request);
            let _ = self.send_worker_envelope(
                session_id,
                DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Refresh, session_id)
                    .with_message("profile refresh"),
            );
        }
        Ok(())
    }

    pub async fn report_viewer_stats(
        &self,
        session_id: &str,
        queue_depth: u32,
        dropped_frames: u64,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        session
            .sync_frontend_viewer_metrics(queue_depth, dropped_frames)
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
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::status(snapshot, message),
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

    pub(crate) async fn push_viewer_worker_state(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::worker_state(snapshot, message),
        )
    }

    pub(crate) fn send_worker_envelope(
        &self,
        session_id: &str,
        envelope: DesktopWorkerEnvelope,
    ) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .worker_tx
            .send(envelope)
            .map_err(|_| AppError::Other("RDP worker control channel closed".to_string()))
    }

    fn send_worker_session_config(
        &self,
        session_id: &str,
        request: &crate::protocols::shared::desktop::DesktopConnectionRequest,
    ) -> Result<()> {
        if self.runtime.get(session_id).is_none() {
            return Ok(());
        }
        let payload = DesktopWorkerSessionConfig {
            width: request.width.max(1),
            height: request.height.max(1),
            target_fps: request.target_fps.max(1),
            host: None,
            port: None,
            username: None,
            password: None,
            proxy: request.proxy.clone(),
            clipboard: None,
        };
        let envelope =
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::ConfigureSession, session_id)
                .with_message("session-config update")
                .with_payload(&payload)
                .map_err(|error| {
                    AppError::Other(format!("RDP worker config encode failed: {error:?}"))
                })?;
        self.send_worker_envelope(session_id, envelope)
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
        app: &AppHandle,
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
        let publisher = DesktopEventPublisher::new(app.clone());
        session.update_clipboard(text.clone()).await;
        session.mark_deferred_control().await;
        publisher.emit(
            session_id,
            DesktopProtocol::Rdp,
            "clipboard",
            None,
            DesktopEventData {
                clipboard: text.clone(),
                ..DesktopEventData::default()
            },
        );
        let _ = self.push_viewer_clipboard(session_id, text).await;
        let _ = self
            .push_viewer_status(session_id, Some("Clipboard synchronized".to_string()))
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
            let _ = self.send_worker_session_config(session_id, &request);
            let _ = self.send_worker_envelope(
                session_id,
                DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Refresh, session_id)
                    .with_message("resize refresh"),
            );
        } else {
            session.mark_deferred_control().await;
        }
        let _ = self
            .push_viewer_status(
                session_id,
                Some(format!("Resolution changed to {width}x{height}")),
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
            let _ = self.send_worker_envelope(
                session_id,
                DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Refresh, session_id)
                    .with_message("fullscreen refresh"),
            );
        } else {
            session.mark_deferred_control().await;
        }
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if fullscreen {
                    "Fullscreen mode enabled".to_string()
                } else {
                    "Fullscreen mode disabled".to_string()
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
        app: &AppHandle,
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

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Rdp,
            "status",
            None,
            DesktopEventData {
                message: Some(if paused {
                    "RDP display updates paused".to_string()
                } else {
                    "RDP display updates resumed".to_string()
                }),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if paused {
                    "RDP display updates paused".to_string()
                } else {
                    "RDP display updates resumed".to_string()
                }),
            )
            .await;
        Ok(())
    }

    pub async fn set_target_fps(
        &self,
        app: &AppHandle,
        session_id: &str,
        target_fps: u16,
    ) -> Result<()> {
        let mut request = self.request(session_id)?;
        request.target_fps = target_fps;
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_target_fps(target_fps).await;
        if self.runtime.get(session_id).is_some() {
            let _ = self.send_worker_session_config(session_id, &request);
        }

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Rdp,
            "status",
            None,
            DesktopEventData {
                message: Some(format!("RDP target FPS preference updated to {target_fps}")),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(format!("RDP target FPS preference updated to {target_fps}")),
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
        app: &AppHandle,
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

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Rdp,
            "status",
            None,
            DesktopEventData {
                message: Some(match bandwidth_mode {
                    DesktopBandwidthMode::Unlimited => {
                        "RDP bandwidth mode set to unlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "RDP bandwidth mode set to auto-detect".to_string()
                    }
                    DesktopBandwidthMode::Manual => {
                        format!("RDP bandwidth mode set to manual ({bandwidth_limit_kib} KiB/s)")
                    }
                }),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(match bandwidth_mode {
                    DesktopBandwidthMode::Unlimited => {
                        "RDP bandwidth mode set to unlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "RDP bandwidth mode set to auto-detect".to_string()
                    }
                    DesktopBandwidthMode::Manual => {
                        format!("RDP bandwidth mode set to manual ({bandwidth_limit_kib} KiB/s)")
                    }
                }),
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
