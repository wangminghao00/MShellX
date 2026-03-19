use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::VncPreferredEncoding;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopEventData, DesktopEventPublisher,
    DesktopFrameChannel, DesktopPerformanceProfile, DesktopProtocol, DesktopViewerControlEventV2,
    DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind,
};

use super::config::VncSessionRequest;
use super::{VncClient, VncInputEvent};

impl VncClient {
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
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::snapshot(snapshot.clone()),
        )?;
        let _ = self.send_worker_envelope(
            session_id,
            DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, session_id)
                .with_message("viewer attached"),
        );
        if let Some(state) = self.runtime.get(session_id) {
            let _ = state.input_tx.send(VncInputEvent::Refresh { full: true });
            if let Some(cursor) = state
                .cursor_metadata
                .read()
                .ok()
                .and_then(|guard| guard.clone())
            {
                let _ = self.viewers.send_control(
                    session_id,
                    DesktopViewerControlEventV2::cursor(snapshot.clone(), cursor),
                );
            }
            if let Some(record) = state
                .cursor_shape_record
                .read()
                .ok()
                .and_then(|guard| guard.clone())
            {
                let _ = self.viewers.send_frame_record(session_id, &record).await;
            }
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
        let mut request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        apply_profile_to_vnc_request(&mut request, profile);
        self.requests
            .insert(session_id.to_string(), request.clone());

        let session = self.sessions.get(session_id)?;
        session.update_profile(profile).await;
        session.update_target_fps(request.policy.target_fps).await;
        session
            .update_bandwidth_mode(request.policy.bandwidth_mode)
            .await;
        session
            .update_bandwidth_limit_kib(request.policy.bandwidth_limit_kib)
            .await;

        if let Some(state) = self.runtime.get(session_id) {
            let _ = state.input_tx.send(VncInputEvent::SetTargetFps {
                fps: request.policy.target_fps,
            });
            let _ = state.input_tx.send(VncInputEvent::ConfigureBandwidth {
                mode: request.policy.bandwidth_mode,
                kib_per_sec: request.policy.bandwidth_limit_kib,
            });
            let _ = state.input_tx.send(VncInputEvent::ApplyProfile {
                profile,
                preferred_encoding: request.preferred_encoding,
                compression_level: request.compression_level,
                quality_level: request.quality_level,
            });
            let _ = state.input_tx.send(VncInputEvent::Refresh { full: true });
        }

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

    pub(crate) async fn push_viewer_bell(
        &self,
        session_id: &str,
        message: Option<String>,
    ) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::bell(snapshot, message),
        )
    }

    pub(crate) async fn push_viewer_trust(&self, session_id: &str) -> Result<()> {
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        self.viewers
            .send_control(session_id, DesktopViewerControlEventV2::trust(snapshot))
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
            .map_err(|_| AppError::Other("VNC worker control channel closed".to_string()))
    }

    pub async fn send_pointer(
        &self,
        _app: &AppHandle,
        session_id: &str,
        x: u16,
        y: u16,
        buttons: u8,
    ) -> Result<()> {
        let request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        if !request.accepts_pointer_input() {
            return Err(AppError::Other("VNC session is view-only".to_string()));
        }
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .input_tx
            .send(VncInputEvent::Pointer { x, y, buttons })
            .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))
    }

    pub async fn send_key(
        &self,
        _app: &AppHandle,
        session_id: &str,
        key: &str,
        down: bool,
    ) -> Result<()> {
        let request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        if !request.accepts_keyboard_input() {
            return Err(AppError::Other("VNC session is view-only".to_string()));
        }
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .input_tx
            .send(VncInputEvent::Key {
                key: key.to_string(),
                down,
            })
            .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))
    }

    pub async fn set_clipboard(
        &self,
        app: &AppHandle,
        session_id: &str,
        text: Option<String>,
    ) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .input_tx
            .send(VncInputEvent::Clipboard { text: text.clone() })
            .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        let session = self.sessions.get(session_id)?;
        session.update_clipboard(text.clone()).await;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "clipboard",
            None,
            DesktopEventData {
                clipboard: text.clone(),
                ..DesktopEventData::default()
            },
        );
        let _ = self.push_viewer_clipboard(session_id, text).await;
        Ok(())
    }

    pub async fn resize(
        &self,
        app: &AppHandle,
        session_id: &str,
        width: u16,
        height: u16,
    ) -> Result<()> {
        let mut request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        request.connection.width = width;
        request.connection.height = height;
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        session.update_dimensions(width, height).await;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(format!(
                    "VNC remote framebuffer stays server-sized; viewport requested {width}x{height}"
                )),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(format!(
            "VNC remote framebuffer stays server-sized; viewport requested {width}x{height}"
        )),
            )
            .await;
        if let Some(state) = self.runtime.get(session_id) {
            let _ = state.input_tx.send(VncInputEvent::Refresh { full: true });
        }
        Ok(())
    }

    pub async fn set_fullscreen(
        &self,
        app: &AppHandle,
        session_id: &str,
        fullscreen: bool,
    ) -> Result<()> {
        let mut request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        request.connection.fullscreen = fullscreen;
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        session.update_fullscreen(fullscreen).await;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(if fullscreen {
                    "Desktop surface entered fullscreen mode".to_string()
                } else {
                    "Desktop surface exited fullscreen mode".to_string()
                }),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if fullscreen {
                    "Desktop surface entered fullscreen mode".to_string()
                } else {
                    "Desktop surface exited fullscreen mode".to_string()
                }),
            )
            .await;
        Ok(())
    }

    pub async fn refresh(&self, app: &AppHandle, session_id: &str, full: bool) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .input_tx
            .send(VncInputEvent::Refresh { full })
            .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(if full {
                    "Requested full VNC framebuffer refresh".to_string()
                } else {
                    "Requested incremental VNC framebuffer refresh".to_string()
                }),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if full {
                    "Requested full VNC framebuffer refresh".to_string()
                } else {
                    "Requested incremental VNC framebuffer refresh".to_string()
                }),
            )
            .await;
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
                .send(VncInputEvent::Pause { paused })
                .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        }

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(if paused {
                    "VNC display updates paused".to_string()
                } else {
                    "VNC display updates resumed".to_string()
                }),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if paused {
                    "VNC display updates paused".to_string()
                } else {
                    "VNC display updates resumed".to_string()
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
        let mut request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        request.policy.target_fps = target_fps;
        request.connection.target_fps = target_fps;
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        session.update_target_fps(target_fps).await;

        if let Some(state) = self.runtime.get(session_id) {
            state
                .input_tx
                .send(VncInputEvent::SetTargetFps { fps: target_fps })
                .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        }

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(format!("VNC target FPS updated to {target_fps}")),
                ..DesktopEventData::default()
            },
        );
        let _ = self
            .push_viewer_status(
                session_id,
                Some(format!("VNC target FPS updated to {target_fps}")),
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
        let mut request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        request.policy.bandwidth_mode = bandwidth_mode;
        request.connection.bandwidth_mode = bandwidth_mode;
        let applied_limit = if matches!(bandwidth_mode, DesktopBandwidthMode::Manual) {
            bandwidth_limit_kib
        } else {
            0
        };
        request.policy.bandwidth_limit_kib = applied_limit;
        request.connection.bandwidth_limit_kib = applied_limit;
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        session.update_bandwidth_mode(bandwidth_mode).await;
        session.update_bandwidth_limit_kib(applied_limit).await;

        if let Some(state) = self.runtime.get(session_id) {
            state
                .input_tx
                .send(VncInputEvent::ConfigureBandwidth {
                    mode: bandwidth_mode,
                    kib_per_sec: applied_limit,
                })
                .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        }

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            None,
            DesktopEventData {
                message: Some(match bandwidth_mode {
                    DesktopBandwidthMode::Unlimited => {
                        "VNC bandwidth mode set to unlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "VNC bandwidth mode set to auto-detect".to_string()
                    }
                    DesktopBandwidthMode::Manual => {
                        format!("VNC bandwidth mode set to manual ({applied_limit} KiB/s)")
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
                        "VNC bandwidth mode set to unlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "VNC bandwidth mode set to auto-detect".to_string()
                    }
                    DesktopBandwidthMode::Manual => {
                        format!("VNC bandwidth mode set to manual ({applied_limit} KiB/s)")
                    }
                }),
            )
            .await;
        Ok(())
    }
}

fn apply_profile_to_vnc_request(
    request: &mut VncSessionRequest,
    profile: DesktopPerformanceProfile,
) {
    request.connection.profile = profile;
    match profile {
        DesktopPerformanceProfile::Lan1080p60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.preferred_encoding = VncPreferredEncoding::Hextile;
            request.compression_level = 2;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::Qhd60 => {
            request.connection.target_fps = 60;
            request.policy.target_fps = 60;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Unlimited;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.preferred_encoding = VncPreferredEncoding::Zrle;
            request.compression_level = 4;
            request.quality_level = 8;
        }
        DesktopPerformanceProfile::WanBalanced => {
            request.connection.target_fps = 30;
            request.policy.target_fps = 30;
            request.connection.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.policy.bandwidth_mode = DesktopBandwidthMode::Auto;
            request.connection.bandwidth_limit_kib = 0;
            request.policy.bandwidth_limit_kib = 0;
            request.preferred_encoding = VncPreferredEncoding::Tight;
            request.compression_level = 7;
            request.quality_level = 6;
        }
    }
}
