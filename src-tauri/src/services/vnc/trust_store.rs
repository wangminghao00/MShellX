use std::io::Cursor;
use std::sync::Arc;

use dashmap::DashMap;
use rusqlite::params;
use rustls::pki_types::CertificateDer;
use rustls::RootCertStore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::db;
use crate::errors::{AppError, Result};
use crate::utils;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VncTrustTarget {
    pub host: String,
    pub port: u16,
    pub server_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VncTrustObservation {
    pub host: String,
    pub port: u16,
    pub server_name: Option<String>,
    pub fingerprint_sha256: String,
    pub peer_certificate_count: u16,
    pub validation: String,
    pub message: Option<String>,
    pub observed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VncTrustedFingerprintRecord {
    pub host: String,
    pub port: u16,
    pub server_name: Option<String>,
    pub fingerprint_sha256: String,
    pub approved_at: i64,
    pub last_used_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VncCustomCaCertificateRecord {
    pub display_name: String,
    pub fingerprint_sha256: String,
    pub added_at: i64,
}

#[derive(Debug, Clone, Default)]
pub struct VncTrustStore {
    observations: Arc<DashMap<String, VncTrustObservation>>,
}

impl VncTrustTarget {
    pub fn new(host: &str, port: u16, server_name: Option<&str>) -> Self {
        Self {
            host: host.trim().to_ascii_lowercase(),
            port,
            server_name: normalize_optional(server_name),
        }
    }

    pub fn from_parts(host: String, port: u16, server_name: Option<String>) -> Self {
        Self::new(&host, port, server_name.as_deref())
    }

    pub fn key(&self) -> String {
        format!(
            "{}:{}:{}",
            self.host,
            self.port,
            self.server_name.clone().unwrap_or_default()
        )
    }
}

impl VncTrustStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_approved(&self, target: &VncTrustTarget, fingerprint_sha256: &str) -> Result<bool> {
        Ok(db::query_optional(
            "SELECT 1
             FROM vnc_trust_store
             WHERE host = ?1 AND port = ?2 AND server_name = ?3 AND fingerprint_sha256 = ?4",
            params![
                target.host,
                i64::from(target.port),
                target.server_name.clone().unwrap_or_default(),
                normalize_fingerprint(fingerprint_sha256),
            ],
            |row| row.get::<_, i64>(0),
        )?
        .is_some())
    }

    pub fn approve(&self, target: &VncTrustTarget, fingerprint_sha256: &str) -> Result<()> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        db::execute(
            "INSERT INTO vnc_trust_store (
                host, port, server_name, fingerprint_sha256, approved_at, last_used_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
             ON CONFLICT(host, port, server_name, fingerprint_sha256)
             DO UPDATE SET last_used_at = excluded.last_used_at",
            params![
                target.host,
                i64::from(target.port),
                target.server_name.clone().unwrap_or_default(),
                normalize_fingerprint(fingerprint_sha256),
                now,
            ],
        )?;
        Ok(())
    }

    pub fn note_approved_usage(
        &self,
        target: &VncTrustTarget,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        db::execute(
            "UPDATE vnc_trust_store
             SET last_used_at = ?1
             WHERE host = ?2 AND port = ?3 AND server_name = ?4 AND fingerprint_sha256 = ?5",
            params![
                now,
                target.host,
                i64::from(target.port),
                target.server_name.clone().unwrap_or_default(),
                normalize_fingerprint(fingerprint_sha256),
            ],
        )?;
        Ok(())
    }

    pub fn list_for_target(
        &self,
        target: &VncTrustTarget,
    ) -> Result<Vec<VncTrustedFingerprintRecord>> {
        db::query_list(
            "SELECT host, port, server_name, fingerprint_sha256, approved_at, last_used_at
             FROM vnc_trust_store
             WHERE host = ?1 AND port = ?2 AND server_name = ?3
             ORDER BY last_used_at DESC, approved_at DESC, id DESC",
            params![
                target.host,
                i64::from(target.port),
                target.server_name.clone().unwrap_or_default(),
            ],
            |row| {
                Ok(VncTrustedFingerprintRecord {
                    host: row.get::<_, String>(0)?,
                    port: row.get::<_, u16>(1)?,
                    server_name: normalize_optional(Some(row.get::<_, String>(2)?.as_str())),
                    fingerprint_sha256: row.get::<_, String>(3)?,
                    approved_at: row.get::<_, i64>(4)?,
                    last_used_at: row.get::<_, i64>(5)?,
                })
            },
        )
    }

    pub fn revoke(&self, target: &VncTrustTarget, fingerprint_sha256: &str) -> Result<bool> {
        Ok(db::execute(
            "DELETE FROM vnc_trust_store
             WHERE host = ?1 AND port = ?2 AND server_name = ?3 AND fingerprint_sha256 = ?4",
            params![
                target.host,
                i64::from(target.port),
                target.server_name.clone().unwrap_or_default(),
                normalize_fingerprint(fingerprint_sha256),
            ],
        )? > 0)
    }

    pub fn list_custom_cas(&self) -> Result<Vec<VncCustomCaCertificateRecord>> {
        db::query_list(
            "SELECT display_name, fingerprint_sha256, added_at
             FROM vnc_custom_ca_store
             ORDER BY added_at DESC, id DESC",
            [],
            |row| {
                Ok(VncCustomCaCertificateRecord {
                    display_name: row.get::<_, String>(0)?,
                    fingerprint_sha256: row.get::<_, String>(1)?,
                    added_at: row.get::<_, i64>(2)?,
                })
            },
        )
    }

    pub fn import_custom_ca_bundle(
        &self,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        let display_name = normalize_display_name(display_name);
        let certificates = parse_certificate_bundle(certificate_bytes)?;
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;

        for certificate_der in certificates {
            let fingerprint = certificate_fingerprint(&certificate_der);
            db::execute(
                "INSERT INTO vnc_custom_ca_store (
                    display_name, fingerprint_sha256, certificate_der, added_at
                 ) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(fingerprint_sha256)
                 DO UPDATE SET display_name = excluded.display_name",
                params![display_name.as_str(), fingerprint, certificate_der, now],
            )?;
        }

        self.list_custom_cas()
    }

    pub fn revoke_custom_ca(&self, fingerprint_sha256: &str) -> Result<bool> {
        Ok(db::execute(
            "DELETE FROM vnc_custom_ca_store
             WHERE fingerprint_sha256 = ?1",
            params![normalize_fingerprint(fingerprint_sha256)],
        )? > 0)
    }

    pub fn append_custom_ca_roots(&self, roots: &mut RootCertStore) -> Result<()> {
        let certificates = db::query_list(
            "SELECT certificate_der FROM vnc_custom_ca_store ORDER BY added_at DESC, id DESC",
            [],
            |row| row.get::<_, Vec<u8>>(0),
        )?;

        for certificate_der in certificates {
            roots
                .add(CertificateDer::from(certificate_der))
                .map_err(|error| {
                    AppError::Other(format!("Load imported VNC custom CA failed: {error}"))
                })?;
        }

        Ok(())
    }

    pub fn record_observation(
        &self,
        target: &VncTrustTarget,
        fingerprint_sha256: &str,
        peer_certificate_count: u16,
        validation: &str,
        message: Option<String>,
    ) {
        self.observations.insert(
            target.key(),
            VncTrustObservation {
                host: target.host.clone(),
                port: target.port,
                server_name: target.server_name.clone(),
                fingerprint_sha256: normalize_fingerprint(fingerprint_sha256),
                peer_certificate_count,
                validation: validation.to_string(),
                message,
                observed_at: utils::unix_timestamp_ms().min(i64::MAX as u64) as i64,
            },
        );
    }

    pub fn take_observation(&self, target: &VncTrustTarget) -> Option<VncTrustObservation> {
        self.observations
            .remove(&target.key())
            .map(|(_, value)| value)
    }

    pub fn require_fingerprint(
        &self,
        target: &VncTrustTarget,
        fingerprint_sha256: Option<&str>,
    ) -> Result<String> {
        fingerprint_sha256
            .map(normalize_fingerprint)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| {
                AppError::Other(format!(
                    "No VNC security fingerprint is available for {}:{}",
                    target.host, target.port
                ))
            })
    }
}

fn normalize_optional(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.to_ascii_lowercase())
}

fn normalize_display_name(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        "Imported CA".to_string()
    } else {
        trimmed.to_string()
    }
}

fn normalize_fingerprint(value: &str) -> String {
    value.trim().to_ascii_uppercase()
}

fn parse_certificate_bundle(bytes: &[u8]) -> Result<Vec<Vec<u8>>> {
    let mut reader = Cursor::new(bytes);
    let parsed_pem = rustls_pemfile::certs(&mut reader)
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|error| AppError::Other(format!("Parse VNC custom CA bundle failed: {error}")))?;

    if !parsed_pem.is_empty() {
        let certificates = parsed_pem
            .into_iter()
            .map(|certificate| certificate.to_vec())
            .collect::<Vec<_>>();
        validate_certificates(&certificates)?;
        return Ok(certificates);
    }

    let candidate = bytes.to_vec();
    validate_certificates(std::slice::from_ref(&candidate))?;
    Ok(vec![candidate])
}

fn validate_certificates(certificates: &[Vec<u8>]) -> Result<()> {
    let mut roots = RootCertStore::empty();
    for certificate in certificates {
        roots
            .add(CertificateDer::from(certificate.clone()))
            .map_err(|error| {
                AppError::Other(format!("Invalid VNC custom CA certificate: {error}"))
            })?;
    }
    Ok(())
}

fn certificate_fingerprint(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

#[cfg(test)]
mod tests {
    use super::{normalize_fingerprint, normalize_optional, VncTrustStore, VncTrustTarget};

    #[test]
    fn trust_target_normalizes_host_and_server_name() {
        let target = VncTrustTarget::new(" Example.TEST ", 5900, Some(" VNC.EXAMPLE "));

        assert_eq!(target.host, "example.test");
        assert_eq!(target.server_name.as_deref(), Some("vnc.example"));
        assert_eq!(target.key(), "example.test:5900:vnc.example");
    }

    #[test]
    fn normalize_fingerprint_uppercases_and_trims() {
        assert_eq!(normalize_fingerprint(" aa:bb:cc "), "AA:BB:CC");
        assert_eq!(
            normalize_optional(Some(" Host.Name ")).as_deref(),
            Some("host.name")
        );
    }

    #[test]
    fn trust_store_records_and_takes_observation() {
        let store = VncTrustStore::new();
        let target = VncTrustTarget::new("host", 5901, None);

        store.record_observation(
            &target,
            "aa:bb",
            1,
            "rsa-aes-server-key-unapproved",
            Some("needs trust".to_string()),
        );

        let observation = store
            .take_observation(&target)
            .expect("observation should exist");
        assert_eq!(observation.fingerprint_sha256, "AA:BB");
        assert_eq!(observation.validation, "rsa-aes-server-key-unapproved");
        assert_eq!(observation.message.as_deref(), Some("needs trust"));

        assert!(store.take_observation(&target).is_none());
    }

    #[test]
    fn require_fingerprint_rejects_missing_value() {
        let store = VncTrustStore::new();
        let target = VncTrustTarget::new("host", 5901, None);

        let error = store
            .require_fingerprint(&target, None)
            .expect_err("missing fingerprint should fail");

        assert!(error.to_string().contains("No VNC security fingerprint"));
    }

    #[test]
    fn require_fingerprint_normalizes_value() {
        let store = VncTrustStore::new();
        let target = VncTrustTarget::new("host", 5901, None);

        let fingerprint = store
            .require_fingerprint(&target, Some(" aa:bb "))
            .expect("fingerprint should normalize");

        assert_eq!(fingerprint, "AA:BB");
    }
}
