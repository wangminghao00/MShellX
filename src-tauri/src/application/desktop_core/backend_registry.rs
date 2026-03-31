use tauri::AppHandle;

use super::descriptor::{build_rdp_descriptor, build_vnc_descriptor};
use crate::application::desktop_backend::{unsupported_desktop_protocol, DesktopRuntimeBackend};
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{RdpConnectOptions, VncConnectOptions};
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustedFingerprintRecord};
use crate::services::{RdpClient, VncClient};
use crate::types::{
    ConnectionConfigNodeDto, ConnectionProtocol, DesktopSessionDescriptorDto,
    DesktopVncCustomCaImportRequest, DesktopVncFingerprintRequest,
};

#[derive(Debug, Clone)]
pub struct DesktopBackendRegistry {
    rdp: RdpClient,
    vnc: VncClient,
}

impl DesktopBackendRegistry {
    #[must_use]
    pub fn new(rdp: RdpClient, vnc: VncClient) -> Self {
        Self { rdp, vnc }
    }

    pub fn backend(&self, protocol: ConnectionProtocol) -> Result<&dyn DesktopRuntimeBackend> {
        match protocol {
            ConnectionProtocol::Rdp => Ok(&self.rdp),
            ConnectionProtocol::Vnc => Ok(&self.vnc),
            other => Err(unsupported_desktop_protocol(other)),
        }
    }

    pub async fn connect(
        &self,
        app: &AppHandle,
        protocol: ConnectionProtocol,
        connection_id: String,
        config: &ConnectionConfigNodeDto,
    ) -> Result<DesktopSessionDescriptorDto> {
        match protocol {
            ConnectionProtocol::Rdp => {
                let info = self
                    .rdp
                    .connect(app, RdpConnectOptions::from_connection(config))
                    .await?;
                Ok(build_rdp_descriptor(
                    info.session_id,
                    connection_id,
                    config,
                    protocol,
                ))
            }
            ConnectionProtocol::Vnc => {
                let options = VncConnectOptions::from_connection(config);
                let info = self.vnc.connect(app, options.clone()).await?;
                Ok(build_vnc_descriptor(
                    info.session_id,
                    connection_id,
                    config,
                    protocol,
                    &options,
                ))
            }
            other => Err(unsupported_desktop_protocol(other)),
        }
    }

    pub async fn trust_vnc_fingerprint(
        &self,
        protocol: ConnectionProtocol,
        app: &AppHandle,
        session_id: &str,
    ) -> Result<()> {
        ensure_vnc_protocol(protocol)?;
        self.vnc.trust_fingerprint(app, session_id).await
    }

    pub async fn list_vnc_fingerprints(
        &self,
        protocol: ConnectionProtocol,
        session_id: &str,
    ) -> Result<Vec<VncTrustedFingerprintRecord>> {
        ensure_vnc_protocol(protocol)?;
        self.vnc.list_trusted_fingerprints(session_id).await
    }

    pub async fn revoke_vnc_fingerprint(
        &self,
        protocol: ConnectionProtocol,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        ensure_vnc_protocol(protocol)?;
        self.vnc
            .revoke_fingerprint_trust(app, &request.session_id, &request.fingerprint_sha256)
            .await
    }

    pub async fn import_vnc_custom_ca(
        &self,
        protocol: ConnectionProtocol,
        app: &AppHandle,
        request: DesktopVncCustomCaImportRequest,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        ensure_vnc_protocol(protocol)?;
        self.vnc
            .import_custom_ca_certificate(
                app,
                &request.session_id,
                &request.display_name,
                certificate_bytes,
            )
            .await
    }

    pub async fn list_vnc_custom_cas(
        &self,
        protocol: ConnectionProtocol,
        session_id: &str,
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        ensure_vnc_protocol(protocol)?;
        self.vnc.list_custom_ca_certificates(session_id).await
    }

    pub async fn revoke_vnc_custom_ca(
        &self,
        protocol: ConnectionProtocol,
        app: &AppHandle,
        request: DesktopVncFingerprintRequest,
    ) -> Result<()> {
        ensure_vnc_protocol(protocol)?;
        self.vnc
            .revoke_custom_ca_certificate(app, &request.session_id, &request.fingerprint_sha256)
            .await
    }
}

fn ensure_vnc_protocol(protocol: ConnectionProtocol) -> Result<()> {
    if matches!(protocol, ConnectionProtocol::Vnc) {
        return Ok(());
    }
    Err(AppError::Other(
        "Only VNC desktop windows support this operation".to_string(),
    ))
}
