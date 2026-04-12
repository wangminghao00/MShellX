use tauri::{AppHandle, Manager};

use super::desktop_core::{
    DesktopBackendRegistry, DesktopCompanionFileSeed, DesktopCompanionStore,
    DesktopSessionDirectory, DesktopSessionRecord, DesktopWindowOperationRegistry,
};
use crate::errors::{AppError, Result};
use crate::infrastructure::desktop_realtime::DesktopRealtimeSender;
use crate::protocols::shared::desktop::DesktopSessionSnapshot;
use crate::services::connections::ConnectionService;
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustedFingerprintRecord};
use crate::services::{RdpClient, VncClient};
use crate::types::{
    ConnectionProtocol, DesktopBandwidthModeRequest, DesktopClipboardRequest,
    DesktopDisplayPauseRequest, DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest,
    DesktopProfileRequest, DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest,
    DesktopSessionAction, DesktopSessionDescriptorDto, DesktopSessionOpenConnectionRequest,
    DesktopTargetFpsRequest, DesktopViewerStatsRequest, DesktopVncCustomCaImportRequest,
    DesktopVncFingerprintRequest,
};

#[derive(Debug, Clone)]
pub struct DesktopSessionsApplicationService {
    connections: ConnectionService,
    backends: DesktopBackendRegistry,
    sessions: DesktopSessionDirectory,
    companion: DesktopCompanionStore,
    window_operations: DesktopWindowOperationRegistry,
}

impl DesktopSessionsApplicationService {
    #[must_use]
    pub fn new(connections: ConnectionService, rdp: RdpClient, vnc: VncClient) -> Self {
        Self {
            connections,
            backends: DesktopBackendRegistry::new(rdp, vnc),
            sessions: DesktopSessionDirectory::new(),
            companion: DesktopCompanionStore::new(),
            window_operations: DesktopWindowOperationRegistry::new(),
        }
    }

    pub async fn open_connection(
        &self,
        app: &AppHandle,
        window_label: &str,
        request: DesktopSessionOpenConnectionRequest,
    ) -> Result<DesktopSessionDescriptorDto> {
        let window_lock = self.window_operations.lock(window_label);
        let _window_guard = window_lock.lock().await;

        self.close_window_sessions_locked(app, window_label).await?;

        let mut config = self
            .connections
            .get_runtime_config(&request.connection_id)?;
        if let Some(password_override) = request.password_override.as_ref() {
            if matches!(config.protocol, ConnectionProtocol::Vnc) {
                config.vnc.params.insert(
                    "Password".to_string(),
                    serde_json::Value::String(password_override.clone()),
                );
            } else {
                config.password = password_override.clone();
            }
        }
        if config.protocol != request.protocol {
            return Err(AppError::Other(format!(
                "Desktop protocol mismatch for {}: expected {:?}, got {:?}",
                request.connection_id, config.protocol, request.protocol
            )));
        }
        if !matches!(
            request.protocol,
            ConnectionProtocol::Rdp | ConnectionProtocol::Vnc
        ) {
            return Err(AppError::Other(format!(
                "Desktop window sessions only support RDP/VNC: {:?}",
                request.protocol
            )));
        }

        let descriptor = self
            .backends
            .connect(
                app,
                request.protocol,
                request.connection_id.clone(),
                &config,
            )
            .await?;

        if app.get_webview_window(window_label).is_none() {
            log::info!(
                "Desktop window `{}` closed before session `{}` finished opening; closing backend session.",
                window_label,
                descriptor.session_id
            );
            self.backends
                .backend(descriptor.protocol)?
                .close_session(app, &descriptor.session_id)
                .await?;
            return Err(AppError::Other(format!(
                "Desktop window `{window_label}` closed before the session finished opening"
            )));
        }

        self.sessions
            .insert(descriptor.clone(), window_label.to_string());
        self.companion.init_session(&descriptor.session_id);
        let _ = self.connections.record_history(&request.connection_id);

        Ok(descriptor)
    }

    pub async fn close(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let record = self.record(session_id)?;
        let result = self
            .backends
            .backend(record.descriptor.protocol)?
            .close_session(app, session_id)
            .await;
        let _ = self.sessions.remove(session_id);
        self.companion.remove_session(session_id);
        result
    }

    pub async fn close_window_sessions(&self, app: &AppHandle, window_label: &str) -> Result<()> {
        let window_lock = self.window_operations.lock(window_label);
        let _window_guard = window_lock.lock().await;
        self.close_window_sessions_locked(app, window_label).await?;
        Ok(())
    }

    pub async fn close_all(&self, app: &AppHandle) -> Result<()> {
        let session_ids = self.sessions.session_ids();
        for session_id in session_ids {
            let _ = self.close(app, &session_id).await;
        }
        Ok(())
    }

    async fn close_window_sessions_locked(
        &self,
        app: &AppHandle,
        window_label: &str,
    ) -> Result<()> {
        let session_ids = self.sessions.session_ids_for_window(window_label);

        for session_id in session_ids {
            let _ = self.close(app, &session_id).await;
        }

        Ok(())
    }

    pub async fn attach_realtime_stream(
        &self,
        session_id: &str,
        sender: DesktopRealtimeSender,
    ) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .attach_viewer(session_id, sender)
            .await?;
        let companion = self.companion.snapshot(session_id);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    pub async fn detach_realtime_stream(&self, session_id: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .detach_viewer(session_id)
            .await
    }

    pub async fn dispatch_action(
        &self,
        app: &AppHandle,
        action: DesktopSessionAction,
    ) -> Result<()> {
        match action {
            DesktopSessionAction::Pointer(request) => self.send_pointer(app, request).await,
            DesktopSessionAction::Key(request) => self.send_key(app, request).await,
            DesktopSessionAction::Clipboard(request) => self.set_clipboard(app, request).await,
            DesktopSessionAction::Refresh(request) => self.refresh(app, request).await,
            DesktopSessionAction::Resize(request) => self.resize(app, request).await,
            DesktopSessionAction::Pause(request) => self.set_display_paused(app, request).await,
            DesktopSessionAction::Profile(request) => self.set_profile(request).await,
            DesktopSessionAction::TargetFps(request) => self.set_target_fps(app, request).await,
            DesktopSessionAction::Bandwidth(request) => {
                self.configure_bandwidth(app, request).await
            }
            DesktopSessionAction::ViewerMetrics(request) => self.report_viewer_stats(request).await,
            DesktopSessionAction::CompanionChat(request) => {
                self.add_companion_chat_message(&request.session_id, &request.text)
                    .await
            }
            DesktopSessionAction::CompanionStageFiles(request) => {
                let files = request
                    .files
                    .into_iter()
                    .map(|file| DesktopCompanionFileSeed {
                        name: file.name,
                        size: file.size,
                        mime_type: file.mime_type,
                    })
                    .collect::<Vec<_>>();
                self.stage_companion_files(&request.session_id, files, request.legacy_mode)
                    .await
            }
            DesktopSessionAction::CompanionRemoveFile(request) => {
                self.remove_companion_file(&request.session_id, &request.file_id)
                    .await
            }
            DesktopSessionAction::CompanionScreenshot(request) => {
                self.note_companion_screenshot(&request.session_id).await
            }
            DesktopSessionAction::CompanionPrintPreview(request) => {
                self.note_companion_print_preview(&request.session_id).await
            }
            DesktopSessionAction::CompanionRecording(request) => {
                self.set_companion_recording(&request.session_id, request.recording)
                    .await
            }
            DesktopSessionAction::Close { session_id } => {
                self.detach_realtime_stream(&session_id).await
            }
        }
    }

    pub async fn send_pointer(
        &self,
        app: &AppHandle,
        request: DesktopPointerRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .send_pointer(app, request)
            .await
    }

    pub async fn send_key(&self, app: &AppHandle, request: DesktopKeyRequest) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .send_key(app, request)
            .await
    }

    pub async fn set_clipboard(
        &self,
        app: &AppHandle,
        request: DesktopClipboardRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .set_clipboard(app, request)
            .await
    }

    pub async fn resize(&self, app: &AppHandle, request: DesktopResizeRequest) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends.backend(protocol)?.resize(app, request).await
    }

    pub async fn refresh(&self, app: &AppHandle, request: DesktopRefreshRequest) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends.backend(protocol)?.refresh(app, request).await
    }

    pub async fn set_fullscreen(
        &self,
        app: &AppHandle,
        request: DesktopFullscreenRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .set_fullscreen(app, request)
            .await
    }

    pub async fn set_display_paused(
        &self,
        app: &AppHandle,
        request: DesktopDisplayPauseRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .set_display_paused(app, request)
            .await
    }

    pub async fn set_profile(&self, request: DesktopProfileRequest) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends.backend(protocol)?.set_profile(request).await
    }

    pub async fn set_target_fps(
        &self,
        app: &AppHandle,
        request: DesktopTargetFpsRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .set_target_fps(app, request)
            .await
    }

    pub async fn configure_bandwidth(
        &self,
        app: &AppHandle,
        request: DesktopBandwidthModeRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .configure_bandwidth(app, request)
            .await
    }

    pub async fn report_viewer_stats(&self, request: DesktopViewerStatsRequest) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .backend(protocol)?
            .report_viewer_stats(request)
            .await
    }

    pub async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let mut snapshot = self
            .backends
            .backend(protocol)?
            .snapshot(session_id)
            .await?;
        snapshot.companion = self.companion.snapshot(session_id);
        Ok(snapshot)
    }

    pub async fn reconnect(
        &self,
        app: &AppHandle,
        request: DesktopReconnectRequest,
    ) -> Result<DesktopSessionDescriptorDto> {
        let record = self.record(&request.session_id)?;
        self.backends
            .backend(record.descriptor.protocol)?
            .reconnect(app, request)
            .await?;
        Ok(record.descriptor)
    }

    pub async fn trust_vnc_fingerprint(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        self.backends
            .trust_vnc_fingerprint(protocol, app, session_id)
            .await
    }

    pub async fn list_vnc_fingerprints(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncTrustedFingerprintRecord>> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        self.backends
            .list_vnc_fingerprints(protocol, session_id)
            .await
    }

    pub async fn revoke_vnc_fingerprint(
        &self,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .revoke_vnc_fingerprint(protocol, app, request)
            .await
    }

    pub async fn import_vnc_custom_ca(
        &self,
        app: &AppHandle,
        request: DesktopVncCustomCaImportRequest,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .import_vnc_custom_ca(protocol, app, request, certificate_bytes)
            .await
    }

    pub async fn list_vnc_custom_cas(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        self.backends
            .list_vnc_custom_cas(protocol, session_id)
            .await
    }

    pub async fn revoke_vnc_custom_ca(
        &self,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        let protocol = self.record(&request.session_id)?.descriptor.protocol;
        self.backends
            .revoke_vnc_custom_ca(protocol, app, request)
            .await
    }

    fn record(&self, session_id: &str) -> Result<DesktopSessionRecord> {
        self.sessions.record(session_id)
    }

    async fn add_companion_chat_message(&self, session_id: &str, text: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.add_chat_message(session_id, text)?;
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    async fn stage_companion_files(
        &self,
        session_id: &str,
        files: Vec<DesktopCompanionFileSeed>,
        legacy_mode: bool,
    ) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.stage_files(session_id, files, legacy_mode);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    async fn remove_companion_file(&self, session_id: &str, file_id: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.remove_file(session_id, file_id);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    async fn note_companion_screenshot(&self, session_id: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.note_screenshot(session_id);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    async fn note_companion_print_preview(&self, session_id: &str) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.note_print_preview(session_id);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }

    async fn set_companion_recording(&self, session_id: &str, recording: bool) -> Result<()> {
        let protocol = self.record(session_id)?.descriptor.protocol;
        let companion = self.companion.set_recording(session_id, recording);
        self.backends
            .backend(protocol)?
            .push_companion(session_id, companion)
            .await
    }
}
