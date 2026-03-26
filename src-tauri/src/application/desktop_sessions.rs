use std::sync::Arc;

use dashmap::DashMap;
use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::infrastructure::desktop_realtime::DesktopRealtimeSender;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopSessionSnapshot, RdpConnectOptions, VncConnectOptions,
};
use crate::services::connections::ConnectionService;
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustedFingerprintRecord};
use crate::services::{RdpClient, VncClient};
use crate::types::{
    ConnectionProtocol, DesktopBandwidthModeRequest, DesktopClipboardRequest,
    DesktopDisplayPauseRequest, DesktopFullscreenRequest, DesktopKeyRequest, DesktopPointerRequest,
    DesktopProfileRequest, DesktopReconnectRequest, DesktopRefreshRequest, DesktopResizeRequest,
    DesktopTargetFpsRequest, DesktopViewerStatsRequest, DesktopVncFingerprintRequest,
    DesktopSessionDescriptorDto, DesktopSessionOpenConnectionRequest, DesktopSessionViewerConfigDto,
    DesktopVncCustomCaImportRequest,
};

#[derive(Debug, Clone)]
struct DesktopSessionRecord {
    descriptor: DesktopSessionDescriptorDto,
    window_label: String,
}

#[derive(Debug, Clone)]
pub struct DesktopSessionsApplicationService {
    connections: ConnectionService,
    rdp: RdpClient,
    vnc: VncClient,
    sessions: Arc<DashMap<String, DesktopSessionRecord>>,
}

impl DesktopSessionsApplicationService {
    #[must_use]
    pub fn new(connections: ConnectionService, rdp: RdpClient, vnc: VncClient) -> Self {
        Self {
            connections,
            rdp,
            vnc,
            sessions: Arc::new(DashMap::new()),
        }
    }

    pub async fn open_connection(
        &self,
        app: &AppHandle,
        window_label: &str,
        request: DesktopSessionOpenConnectionRequest,
    ) -> Result<DesktopSessionDescriptorDto> {
        self.close_window_sessions(app, window_label).await?;

        let mut config = self
            .connections
            .get_runtime_config(&request.connection_id)?;
        if let Some(password_override) = request.password_override.as_ref() {
            config.password = password_override.clone();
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

        let descriptor = match request.protocol {
            ConnectionProtocol::Rdp => {
                let info = self
                    .rdp
                    .connect(app, RdpConnectOptions::from_connection(&config))
                    .await?;
                DesktopSessionDescriptorDto {
                    session_id: info.session_id,
                    protocol: request.protocol,
                    connection_id: request.connection_id.clone(),
                    host: config.host.clone(),
                    port: config.port as u16,
                    display_name: config.name.clone(),
                    viewer: None,
                }
            }
            ConnectionProtocol::Vnc => {
                let info = self
                    .vnc
                    .connect(app, VncConnectOptions::from_connection(&config))
                    .await?;
                DesktopSessionDescriptorDto {
                    session_id: info.session_id,
                    protocol: request.protocol,
                    connection_id: request.connection_id.clone(),
                    host: config.host.clone(),
                    port: config.port as u16,
                    display_name: config.name.clone(),
                    viewer: Some(DesktopSessionViewerConfigDto {
                        launch_window_mode: config.vnc_launch_window_mode.clone(),
                        scaling_mode: config.vnc_scaling_mode.clone(),
                        scale_percent: config.vnc_scale_percent.clamp(25, 300) as u16,
                        preserve_aspect_ratio: config.vnc_preserve_aspect_ratio,
                        key_passthrough: config.vnc_key_passthrough,
                        view_only: config.vnc_view_only,
                        map_clipboard: config.vnc_map_clipboard,
                        shared_session: config.vnc_shared_session,
                        cursor_mode: config.vnc_cursor_mode.clone(),
                    }),
                }
            }
            other => {
                return Err(AppError::Other(format!(
                    "Unsupported desktop window protocol: {other:?}"
                )))
            }
        };

        let _ = self.connections.record_history(&request.connection_id);
        self.sessions.insert(
            descriptor.session_id.clone(),
            DesktopSessionRecord {
                descriptor: descriptor.clone(),
                window_label: window_label.to_string(),
            },
        );

        Ok(descriptor)
    }

    pub async fn close(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let record = self.record(session_id)?;
        let result = match record.descriptor.protocol {
            ConnectionProtocol::Rdp => self.rdp.close_session(app, session_id).await,
            ConnectionProtocol::Vnc => self.vnc.close_session(app, session_id).await,
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        };
        self.sessions.remove(session_id);
        result
    }

    pub async fn close_window_sessions(&self, app: &AppHandle, window_label: &str) -> Result<()> {
        let session_ids = self
            .sessions
            .iter()
            .filter_map(|entry| {
                if entry.value().window_label == window_label {
                    Some(entry.key().clone())
                } else {
                    None
                }
            })
            .collect::<Vec<_>>();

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
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .attach_viewer(session_id, sender)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .attach_viewer(session_id, sender)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn detach_realtime_stream(&self, session_id: &str) -> Result<()> {
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => self.rdp.detach_viewer(session_id).await,
            ConnectionProtocol::Vnc => self.vnc.detach_viewer(session_id).await,
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn send_pointer(
        &self,
        app: &AppHandle,
        request: DesktopPointerRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .send_pointer(
                        app,
                        &request.session_id,
                        request.x,
                        request.y,
                        request.buttons,
                    )
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .send_pointer(
                        app,
                        &request.session_id,
                        request.x,
                        request.y,
                        request.buttons,
                    )
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn send_key(&self, app: &AppHandle, request: DesktopKeyRequest) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .send_key(app, &request.session_id, &request.key, request.down)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .send_key(app, &request.session_id, &request.key, request.down)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn set_clipboard(
        &self,
        app: &AppHandle,
        request: DesktopClipboardRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .set_clipboard(app, &request.session_id, request.text)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .set_clipboard(app, &request.session_id, request.text)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn resize(&self, app: &AppHandle, request: DesktopResizeRequest) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .resize(app, &request.session_id, request.width, request.height)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .resize(app, &request.session_id, request.width, request.height)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn refresh(&self, app: &AppHandle, request: DesktopRefreshRequest) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => self.rdp.refresh(app, &request.session_id).await,
            ConnectionProtocol::Vnc => {
                self.vnc
                    .refresh(app, &request.session_id, request.full.unwrap_or(false))
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn set_fullscreen(
        &self,
        app: &AppHandle,
        request: DesktopFullscreenRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .set_fullscreen(app, &request.session_id, request.fullscreen)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .set_fullscreen(app, &request.session_id, request.fullscreen)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn set_display_paused(
        &self,
        app: &AppHandle,
        request: DesktopDisplayPauseRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .set_display_paused(app, &request.session_id, request.paused)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .set_display_paused(app, &request.session_id, request.paused)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn set_profile(&self, request: DesktopProfileRequest) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .set_profile(&request.session_id, request.profile)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .set_profile(&request.session_id, request.profile)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn set_target_fps(
        &self,
        app: &AppHandle,
        request: DesktopTargetFpsRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .set_target_fps(app, &request.session_id, request.target_fps)
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .set_target_fps(app, &request.session_id, request.target_fps)
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn configure_bandwidth(
        &self,
        app: &AppHandle,
        request: DesktopBandwidthModeRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .configure_bandwidth(
                        app,
                        &request.session_id,
                        map_bandwidth_mode(request.bandwidth_mode),
                        request.bandwidth_limit_kib.unwrap_or(0),
                    )
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .configure_bandwidth(
                        app,
                        &request.session_id,
                        map_bandwidth_mode(request.bandwidth_mode),
                        request.bandwidth_limit_kib.unwrap_or(0),
                    )
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn report_viewer_stats(&self, request: DesktopViewerStatsRequest) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp
                    .report_viewer_stats(
                        &request.session_id,
                        request.queued_records,
                        request.dropped_records,
                    )
                    .await
            }
            ConnectionProtocol::Vnc => {
                self.vnc
                    .report_viewer_stats(
                        &request.session_id,
                        request.queued_records,
                        request.dropped_records,
                    )
                    .await
            }
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn snapshot(&self, session_id: &str) -> Result<DesktopSessionSnapshot> {
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Rdp => self.rdp.get_session_snapshot(session_id).await,
            ConnectionProtocol::Vnc => self.vnc.get_session_snapshot(session_id).await,
            other => Err(AppError::Other(format!(
                "Unsupported desktop window protocol: {other:?}"
            ))),
        }
    }

    pub async fn reconnect(
        &self,
        app: &AppHandle,
        request: DesktopReconnectRequest,
    ) -> Result<DesktopSessionDescriptorDto> {
        let record = self.record(&request.session_id)?;
        match record.descriptor.protocol {
            ConnectionProtocol::Rdp => {
                self.rdp.reconnect(app, &request.session_id).await?;
            }
            ConnectionProtocol::Vnc => {
                self.vnc.reconnect(app, &request.session_id).await?;
            }
            other => {
                return Err(AppError::Other(format!(
                    "Unsupported desktop window protocol: {other:?}"
                )))
            }
        }
        Ok(record.descriptor)
    }

    pub async fn trust_vnc_fingerprint(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => self.vnc.trust_fingerprint(app, session_id).await,
            _ => Err(AppError::Other(
                "Only VNC desktop windows support security fingerprint trust".to_string(),
            )),
        }
    }

    pub async fn list_vnc_fingerprints(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncTrustedFingerprintRecord>> {
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => self.vnc.list_trusted_fingerprints(session_id).await,
            _ => Err(AppError::Other(
                "Only VNC desktop windows support security fingerprint trust".to_string(),
            )),
        }
    }

    pub async fn revoke_vnc_fingerprint(
        &self,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => {
                self.vnc
                    .revoke_fingerprint_trust(
                        app,
                        &request.session_id,
                        &request.fingerprint_sha256,
                    )
                    .await
            }
            _ => Err(AppError::Other(
                "Only VNC desktop windows support security fingerprint trust".to_string(),
            )),
        }
    }

    pub async fn import_vnc_custom_ca(
        &self,
        app: &AppHandle,
        request: DesktopVncCustomCaImportRequest,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => {
                self.vnc
                    .import_custom_ca_certificate(
                        app,
                        &request.session_id,
                        &request.display_name,
                        certificate_bytes,
                    )
                    .await
            }
            _ => Err(AppError::Other(
                "Only VNC desktop windows support custom CA management".to_string(),
            )),
        }
    }

    pub async fn list_vnc_custom_cas(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        match self.record(session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => self.vnc.list_custom_ca_certificates(session_id).await,
            _ => Err(AppError::Other(
                "Only VNC desktop windows support custom CA management".to_string(),
            )),
        }
    }

    pub async fn revoke_vnc_custom_ca(
        &self,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        match self.record(&request.session_id)?.descriptor.protocol {
            ConnectionProtocol::Vnc => {
                self.vnc
                    .revoke_custom_ca_certificate(
                        app,
                        &request.session_id,
                        &request.fingerprint_sha256,
                    )
                    .await
            }
            _ => Err(AppError::Other(
                "Only VNC desktop windows support custom CA management".to_string(),
            )),
        }
    }

    fn record(&self, session_id: &str) -> Result<DesktopSessionRecord> {
        self.sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))
    }
}

fn map_bandwidth_mode(mode: crate::types::DesktopBandwidthMode) -> DesktopBandwidthMode {
    match mode {
        crate::types::DesktopBandwidthMode::Unlimited => DesktopBandwidthMode::Unlimited,
        crate::types::DesktopBandwidthMode::Manual => DesktopBandwidthMode::Manual,
        crate::types::DesktopBandwidthMode::Auto => DesktopBandwidthMode::Auto,
    }
}
