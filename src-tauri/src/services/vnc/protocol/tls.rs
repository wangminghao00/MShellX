use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::client::WebPkiServerVerifier;
use rustls::pki_types::CertificateDer;
use rustls::pki_types::ServerName;
use rustls::{ClientConfig, RootCertStore};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use tokio_rustls::TlsConnector;

use crate::errors::{AppError, Result};
use crate::services::vnc::{VncTrustStore, VncTrustTarget};

#[derive(Debug)]
struct ApprovedFingerprintServerCertVerifier {
    inner: Arc<dyn ServerCertVerifier>,
    trust_store: VncTrustStore,
    trust_target: VncTrustTarget,
}

pub(super) fn build_tls_connector(
    trust_target: &VncTrustTarget,
    trust_store: &VncTrustStore,
    auth_certificate_path: Option<&str>,
) -> Result<TlsConnector> {
    let mut roots = RootCertStore::empty();
    let certificate_result = rustls_native_certs::load_native_certs();
    for certificate in certificate_result.certs {
        roots.add(certificate).map_err(|error| {
            AppError::Other(format!("Load native TLS certificate failed: {error}"))
        })?;
    }
    trust_store.append_custom_ca_roots(&mut roots)?;
    append_session_auth_certificate_roots(&mut roots, auth_certificate_path)?;
    let roots = Arc::new(roots);
    let verifier: Arc<dyn ServerCertVerifier> = Arc::new(ApprovedFingerprintServerCertVerifier {
        inner: WebPkiServerVerifier::builder(roots.clone())
            .build()
            .map_err(|error| AppError::Other(format!("Build VNC TLS verifier failed: {error}")))?,
        trust_store: trust_store.clone(),
        trust_target: trust_target.clone(),
    });
    let config = ClientConfig::builder()
        .dangerous()
        .with_custom_certificate_verifier(verifier)
        .with_no_client_auth();
    Ok(TlsConnector::from(Arc::new(config)))
}

fn append_session_auth_certificate_roots(
    roots: &mut RootCertStore,
    auth_certificate_path: Option<&str>,
) -> Result<()> {
    let Some(path) = auth_certificate_path
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return Ok(());
    };
    let bytes = std::fs::read(path).map_err(|error| {
        AppError::Other(format!("Read VNC AuthCertificate {path} failed: {error}"))
    })?;
    let mut reader = std::io::Cursor::new(bytes.as_slice());
    let parsed_pem = rustls_pemfile::certs(&mut reader)
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|error| {
            AppError::Other(format!("Parse VNC AuthCertificate {path} failed: {error}"))
        })?;

    let certificates = if parsed_pem.is_empty() {
        vec![CertificateDer::from(bytes)]
    } else {
        parsed_pem
    };

    for certificate in certificates {
        roots.add(certificate).map_err(|error| {
            AppError::Other(format!(
                "Load VNC AuthCertificate {path} into trust roots failed: {error}"
            ))
        })?;
    }
    Ok(())
}

pub(super) fn sha256_fingerprint(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

impl ServerCertVerifier for ApprovedFingerprintServerCertVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &rustls::pki_types::CertificateDer<'_>,
        intermediates: &[rustls::pki_types::CertificateDer<'_>],
        server_name: &ServerName<'_>,
        ocsp_response: &[u8],
        now: rustls::pki_types::UnixTime,
    ) -> std::result::Result<ServerCertVerified, rustls::Error> {
        let fingerprint = sha256_fingerprint(end_entity.as_ref());
        let peer_certificate_count = intermediates.len().saturating_add(1) as u16;

        match self.inner.verify_server_cert(
            end_entity,
            intermediates,
            server_name,
            ocsp_response,
            now,
        ) {
            Ok(verified) => {
                self.trust_store.record_observation(
                    &self.trust_target,
                    &fingerprint,
                    peer_certificate_count,
                    "native-root-store",
                    None,
                );
                Ok(verified)
            }
            Err(error) => {
                let detail = error.to_string();
                let approved = self
                    .trust_store
                    .is_approved(&self.trust_target, &fingerprint)
                    .map_err(|trust_error| rustls::Error::General(trust_error.to_string()))?;
                if approved {
                    let _ = self
                        .trust_store
                        .note_approved_usage(&self.trust_target, &fingerprint);
                    self.trust_store.record_observation(
                        &self.trust_target,
                        &fingerprint,
                        peer_certificate_count,
                        "approved-fingerprint-store",
                        Some(detail),
                    );
                    Ok(ServerCertVerified::assertion())
                } else {
                    self.trust_store.record_observation(
                        &self.trust_target,
                        &fingerprint,
                        peer_certificate_count,
                        "rejected-untrusted-certificate",
                        Some(detail.clone()),
                    );
                    Err(rustls::Error::General(format!(
                        "VNC TLS certificate rejected for {}:{} (server name: {}): {detail}. SHA-256: {fingerprint}",
                        self.trust_target.host,
                        self.trust_target.port,
                        self.trust_target
                            .server_name
                            .clone()
                            .unwrap_or_else(|| "--".to_string())
                    )))
                }
            }
        }
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        self.inner.verify_tls12_signature(message, cert, dss)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &rustls::pki_types::CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        self.inner.verify_tls13_signature(message, cert, dss)
    }

    fn supported_verify_schemes(&self) -> Vec<rustls::SignatureScheme> {
        self.inner.supported_verify_schemes()
    }
}
