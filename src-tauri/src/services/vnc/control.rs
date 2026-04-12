#[path = "control_profile.rs"]
mod control_profile;
#[path = "control_viewer.rs"]
mod control_viewer;

use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::infrastructure::desktop_realtime::DesktopRealtimeSender;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopPerformanceProfile, DesktopRemoteResizeMode,
    DesktopViewerControlEventV2, DesktopViewerPressureTransition, runtime_error_args,
};

use self::control_profile::apply_profile_to_vnc_request;
use super::render::{prepare_recovery_frame, send_prepared_frame};
use super::{VncClient, VncInputEvent};

impl VncClient {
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
        self.viewers.send_control(
            session_id,
            DesktopViewerControlEventV2::snapshot(snapshot.clone()),
        )?;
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
            .push_viewer_status_with_args(
                session_id,
                Some("desktop.status.profileSet".to_string()),
                Some(runtime_error_args(&[(
                    "profile",
                    profile.label().to_string(),
                )])),
            )
            .await;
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
        let transition = session
            .sync_frontend_viewer_metrics(queue_depth, dropped_frames, renderer_backend)
            .await;
        if matches!(transition, DesktopViewerPressureTransition::EnteredRecovery) {
            let drag_active = self
                .runtime
                .get(session_id)
                .map(|entry| entry.interaction.is_interactive_drag_active())
                .unwrap_or(false);
            if drag_active {
                if let Some(state) = self.runtime.get(session_id) {
                    state.interaction.defer_recovery_frame();
                }
            } else {
                let _ = self.push_viewer_recovery_frame(session_id).await;
            }
        }
        if self.viewers.is_attached(session_id) {
            let _ = self.push_viewer_metrics(session_id).await;
        }
        Ok(())
    }

    pub(crate) async fn push_viewer_recovery_frame(&self, session_id: &str) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let (prepared, full_frame_rgba) = {
            let framebuffer = state
                .framebuffer
                .read()
                .map_err(|_| AppError::Other("VNC framebuffer lock poisoned".to_string()))?;
            let mut frame_scratch = Vec::new();
            framebuffer.write_composited_rgba_into(state.cursor_mode, &mut frame_scratch);
            (prepare_recovery_frame(&framebuffer), frame_scratch)
        };
        send_prepared_frame(
            &self.viewers,
            session_id,
            &prepared,
            Some(full_frame_rgba.as_slice()),
        )
        .await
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
        state.interaction.note_pointer_event(buttons);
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
        _app: &AppHandle,
        session_id: &str,
        text: Option<String>,
    ) -> Result<()> {
        let request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        if !request.allow_client_clipboard {
            return Err(AppError::Other(
                "VNC client clipboard sending is disabled by ClientCutText".to_string(),
            ));
        }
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
        let _ = self.push_viewer_clipboard(session_id, text).await;
        Ok(())
    }

    pub async fn resize(
        &self,
        _app: &AppHandle,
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
        let dynamic_resolution = request.dynamic_resolution;
        self.requests.insert(session_id.to_string(), request);

        let session = self.sessions.get(session_id)?;
        let resize_mode = session.snapshot().await.capabilities.remote_resize_mode;
        let (status_message_key, status_message_args) = if dynamic_resolution
            && matches!(
                resize_mode,
                DesktopRemoteResizeMode::Protocol | DesktopRemoteResizeMode::Probing
            ) {
            (
                "desktop.status.vncResizeRequested".to_string(),
                runtime_error_args(&[
                    ("width", width.to_string()),
                    ("height", height.to_string()),
                ]),
            )
        } else {
            session.update_dimensions(width, height).await;
            (
                "desktop.status.vncViewportResizeRequested".to_string(),
                runtime_error_args(&[
                    ("width", width.to_string()),
                    ("height", height.to_string()),
                ]),
            )
        };
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some(status_message_key),
                Some(status_message_args),
            )
            .await;
        if let Some(state) = self.runtime.get(session_id) {
            let _ = if dynamic_resolution {
                state.input_tx.send(VncInputEvent::Resize { width, height })
            } else {
                state.input_tx.send(VncInputEvent::Refresh { full: true })
            };
        }
        Ok(())
    }

    pub async fn set_fullscreen(
        &self,
        _app: &AppHandle,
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

    pub async fn refresh(&self, _app: &AppHandle, session_id: &str, full: bool) -> Result<()> {
        let state = self
            .runtime
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        state
            .input_tx
            .send(VncInputEvent::Refresh { full })
            .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if full {
                    "desktop.status.vncRefreshFullRequested".to_string()
                } else {
                    "desktop.status.vncRefreshIncrementalRequested".to_string()
                }),
            )
            .await;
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
                .send(VncInputEvent::Pause { paused })
                .map_err(|_| AppError::Other("VNC session input channel closed".to_string()))?;
        }
        let _ = self
            .push_viewer_status(
                session_id,
                Some(if paused {
                    "desktop.status.vncDisplayPaused".to_string()
                } else {
                    "desktop.status.vncDisplayResumed".to_string()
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
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some("desktop.status.vncTargetFpsUpdated".to_string()),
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
        let _ = self
            .push_viewer_status_with_args(
                session_id,
                Some(match bandwidth_mode {
                    DesktopBandwidthMode::Unlimited => {
                        "desktop.status.vncBandwidthUnlimited".to_string()
                    }
                    DesktopBandwidthMode::Auto => {
                        "desktop.status.vncBandwidthAuto".to_string()
                    }
                    DesktopBandwidthMode::Manual => "desktop.status.vncBandwidthManual".to_string(),
                }),
                if matches!(bandwidth_mode, DesktopBandwidthMode::Manual) {
                    Some(runtime_error_args(&[(
                        "limitKib",
                        applied_limit.to_string(),
                    )]))
                } else {
                    None
                },
            )
            .await;
        Ok(())
    }
}
