use tauri::AppHandle;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopConnectionState, DesktopEventData, DesktopEventPublisher, DesktopProtocol,
};

use super::config::VncSessionRequest;
use super::{
    VncClient, VncCustomCaCertificateRecord, VncTrustApprovalRecord, VncTrustObservation,
    VncTrustTarget,
};

impl VncClient {
    pub async fn list_certificate_approvals(
        &self,
        session_id: &str,
    ) -> Result<Vec<VncTrustApprovalRecord>> {
        let target = self.resolve_certificate_target(session_id).await?;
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
                    "Imported VNC custom CA bundle {}; reconnect to apply new trust roots",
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

    pub async fn approve_certificate(&self, app: &AppHandle, session_id: &str) -> Result<()> {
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
                message: Some("Approved VNC certificate fingerprint; reconnecting".to_string()),
                ..DesktopEventData::default()
            },
        );

        self.reconnect(app, session_id).await
    }

    pub async fn revoke_certificate(
        &self,
        app: &AppHandle,
        session_id: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let session = self.sessions.get(session_id)?;
        let target = self.resolve_certificate_target(session_id).await?;
        let fingerprint = self
            .trust
            .require_fingerprint(&target, Some(fingerprint_sha256))?;
        if !self.trust.revoke(&target, &fingerprint)? {
            return Err(AppError::Other(format!(
                "No VNC certificate approval exists for {}:{}",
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

        let publisher = DesktopEventPublisher::new(app.clone());
        publisher.emit(
            session_id,
            DesktopProtocol::Vnc,
            "status",
            Some(snapshot.state),
            DesktopEventData {
                message: Some(
                    "Revoked approved VNC certificate fingerprint; future reconnects will require trust review"
                        .to_string(),
                ),
                ..DesktopEventData::default()
            },
        );

        Ok(())
    }

    async fn resolve_certificate_target(&self, session_id: &str) -> Result<VncTrustTarget> {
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
        let target = VncTrustTarget::from_parts(
            request.connection.host.clone(),
            request.connection.port,
            request
                .tls_server_name
                .clone()
                .or_else(|| Some(request.connection.host.clone())),
        );
        self.trust.take_observation(&target)
    }
}
