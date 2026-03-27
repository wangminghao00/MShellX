use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
};

use super::config::VncSessionRequest;
use super::{
    VncClient, VncCustomCaCertificateRecord, VncTrustObservation, VncTrustTarget,
    VncTrustedFingerprintRecord,
};

impl VncClient {
    pub async fn list_trusted_fingerprints(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncTrustedFingerprintRecord>> {
        let target = self.resolve_fingerprint_target(session_id).await?;
        self.trust.list_for_target(&target)
    }

    pub async fn list_custom_ca_certificates(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        let _ = self.sessions.get(session_id)?;
        self.trust.list_custom_cas()
    }

    pub async fn import_custom_ca_certificate(
        &self,
        app: &AppHandle,
        session_id: &str,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        let session = self.sessions.get(session_id)?;
        let imported = self
            .trust
            .import_custom_ca_bundle(display_name, certificate_bytes)?;
        let snapshot = session.snapshot().await;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(snapshot.state),
            DesktopEventData {
                message: Some(format!(
                    "Imported VNC custom CA bundle {}; reconnect to apply the new trust roots",
                    display_name.trim()
                )),
                ..DesktopEventData::default()
            },
        );
        Ok(imported)
    }

    pub async fn revoke_custom_ca_certificate(
        &self,
        app: &AppHandle,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        let fingerprint = fingerprint_sha256.trim().to_ascii_uppercase();
        if fingerprint.is_empty() {
            return Err(AppError::Other(
                "No VNC custom CA fingerprint was provided".to_string(),
            ));
        }
        if !self.trust.revoke_custom_ca(&fingerprint)? {
            return Err(AppError::Other(format!(
                "No imported VNC custom CA exists for fingerprint {}",
                fingerprint
            )));
        }

        let snapshot = session.snapshot().await;
        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(snapshot.state),
            DesktopEventData {
                message: Some(
                    "Removed imported VNC custom CA; future reconnects will use the updated trust roots"
                        .to_string(),
                ),
                ..DesktopEventData::default()
            },
        );
        Ok(())
    }

    pub async fn trust_fingerprint(&self, app: &AppHandle, session_id: &str) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        let snapshot = session.snapshot().await;
        let security =
            snapshot.metadata.security.clone().ok_or_else(|| {
                AppError::Other("VNC security metadata is not available".to_string())
            })?;
        let target = VncTrustTarget::from_parts(
            snapshot.metadata.host.clone(),
            snapshot.metadata.port,
            security.tls_server_name.clone(),
        );
        let fingerprint = self.trust.require_fingerprint(
            &target,
            security.peer_certificate_fingerprint_sha256.as_deref(),
        )?;
        self.trust.approve(&target, &fingerprint)?;

        let fingerprint_label = if security.transport.contains("rsa-aes") {
            "server key fingerprint"
        } else {
            "certificate fingerprint"
        };
        let mut next_security = security;
        next_security.tls_validation = Some("approved-fingerprint-store".to_string());
        session.update_security(Some(next_security)).await;

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(DesktopConnectionState::Reconnecting),
            DesktopEventData {
                message: Some(format!(
                    "Approved VNC {fingerprint_label}; reconnecting"
                )),
                ..DesktopEventData::default()
            },
        );

        self.reconnect(app, session_id).await
    }

    pub async fn revoke_fingerprint_trust(
        &self,
        app: &AppHandle,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        let target = self.resolve_fingerprint_target(session_id).await?;
        let fingerprint = self
            .trust
            .require_fingerprint(&target, Some(fingerprint_sha256))?;
        if !self.trust.revoke(&target, &fingerprint)? {
            return Err(AppError::Other(format!(
                "No approved VNC security fingerprint exists for {}:{}",
                target.host, target.port
            )));
        }

        let snapshot = session.snapshot().await;
        if let Some(mut security) = snapshot.metadata.security.clone() {
            if security.peer_certificate_fingerprint_sha256.as_deref() == Some(fingerprint.as_str())
                && security.tls_validation.as_deref() == Some("approved-fingerprint-store")
            {
                security.tls_validation = Some("approval-revoked-live-session".to_string());
                session.update_security(Some(security)).await;
            }
        }
        let fingerprint_label = if snapshot
            .metadata
            .security
            .as_ref()
            .map(|value| value.transport.contains("rsa-aes"))
            .unwrap_or(false)
        {
            "server key fingerprint"
        } else {
            "security fingerprint"
        };

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(snapshot.state),
            DesktopEventData {
                message: Some(
                    format!(
                        "Revoked approved VNC {fingerprint_label}; future reconnects will require trust review"
                    ),
                ),
                ..DesktopEventData::default()
            },
        );

        Ok(())
    }

    async fn resolve_fingerprint_target(&self, session_id: &str) -> Result<VncTrustTarget> {
        let request = self
            .requests
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let snapshot = self.sessions.get(session_id)?.snapshot().await;
        let server_name = snapshot
            .metadata
            .security
            .as_ref()
            .and_then(|security| security.tls_server_name.clone())
            .or_else(|| request.tls_server_name.clone());

        Ok(VncTrustTarget::from_parts(
            request.connection.host.clone(),
            request.connection.port,
            server_name,
        ))
    }

    pub(super) fn take_trust_observation(
        &self,
        request: &VncSessionRequest,
    ) -> Option<VncTrustObservation> {
        let primary = VncTrustTarget::from_parts(
            request.connection.host.clone(),
            request.connection.port,
            request
                .tls_server_name
                .clone()
                .or_else(|| Some(request.connection.host.clone())),
        );
        if let Some(observation) = self.trust.take_observation(&primary) {
            return Some(observation);
        }
        let fallback = VncTrustTarget::from_parts(
            request.connection.host.clone(),
            request.connection.port,
            None,
        );
        self.trust.take_observation(&fallback)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocols::shared::desktop::{
        DesktopBandwidthMode, DesktopConnectionRequest, DesktopPerformanceProfile, VncAuthMode,
        VncColorLevel, VncCursorMode, VncEncryptionPolicy, VncPreferredEncoding,
    };
    use crate::services::vnc::config::VncRuntimePolicy;
    use crate::services::VncTrustStore;

    fn sample_request() -> VncSessionRequest {
        VncSessionRequest {
            connection: DesktopConnectionRequest {
                host: "10.0.0.9".to_string(),
                port: 5901,
                username: Some("demo".to_string()),
                password: Some("secret".to_string()),
                proxy: None,
                strict_remote_identity: false,
                tls_server_name: None,
                tls_validation: "systemOrTrustStore".to_string(),
                width: 1280,
                height: 720,
                fullscreen: false,
                target_fps: 30,
                dynamic_resize: false,
                bandwidth_mode: DesktopBandwidthMode::Auto,
                bandwidth_limit_kib: 0,
                profile: DesktopPerformanceProfile::WanBalanced,
                clipboard: true,
                local_drive_mapping: false,
                printer_redirect: false,
                smart_acceleration: false,
                auto_reconnect: true,
                connect_timeout_ms: 8000,
                health_check_ms: 5000,
                backup_targets: vec![],
                transport_priority: vec!["tcp".to_string()],
                quic_enabled: false,
                nat_mode: "off".to_string(),
                stun_servers: Vec::new(),
                turn_servers: Vec::new(),
                relay_endpoint: None,
                relay_token: None,
            },
            auth_certificate_path: None,
            view_only: false,
            shared_session: true,
            accept_bell: true,
            allow_client_clipboard: true,
            allow_server_clipboard: true,
            send_initial_clipboard: false,
            server_clipboard_grace_time_ms: 1000,
            auto_reconnect: true,
            dynamic_resolution: false,
            preferred_encoding: VncPreferredEncoding::Auto,
            color_level: VncColorLevel::Full,
            compression_level: 6,
            quality_level: 6,
            cursor_mode: VncCursorMode::Remote,
            auth_mode: VncAuthMode::Auto,
            encryption_policy: VncEncryptionPolicy::ServerChoice,
            tls_server_name: Some("vnc.example".to_string()),
            proxy: None,
            policy: VncRuntimePolicy::default(),
            effective_params: std::collections::BTreeMap::new(),
            resolved_params: std::collections::BTreeMap::new(),
        }
    }

    #[test]
    fn take_trust_observation_falls_back_to_host_without_server_name() {
        let client = VncClient::new(
            VncTrustStore::new(),
            crate::infrastructure::desktop_realtime::DesktopRealtimeSessionHub::default(),
        );
        let request = sample_request();
        let host_only_target = VncTrustTarget::new("10.0.0.9", 5901, None);

        client.trust.record_observation(
            &host_only_target,
            "AA:BB",
            1,
            "rsa-aes-server-key-unapproved",
            Some("trust required".to_string()),
        );

        let observation = client
            .take_trust_observation(&request)
            .expect("fallback observation should be returned");

        assert_eq!(observation.fingerprint_sha256, "AA:BB");
        assert_eq!(observation.message.as_deref(), Some("trust required"));
    }
}
