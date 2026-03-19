use rusqlite::params;
use serde::Serialize;

use crate::db;
use crate::errors::{AppError, Result};
use crate::utils;

#[derive(Debug, Clone)]
pub struct SshKnownHostTarget {
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKnownHostRecord {
    pub host: String,
    pub port: u16,
    pub key_type: String,
    pub fingerprint_sha256: String,
    pub added_at: i64,
    pub last_used_at: i64,
}

#[derive(Debug, Clone, Default)]
pub struct SshKnownHosts;

impl SshKnownHostTarget {
    pub fn new(host: &str, port: u16) -> Self {
        Self {
            host: normalize_host(host),
            port,
        }
    }
}

impl SshKnownHosts {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_approved(
        &self,
        target: &SshKnownHostTarget,
        key_type: &str,
        fingerprint_sha256: &str,
    ) -> Result<bool> {
        Ok(db::query_optional(
            "SELECT 1
             FROM ssh_known_hosts
             WHERE host = ?1 AND port = ?2 AND key_type = ?3 AND fingerprint_sha256 = ?4",
            params![
                target.host,
                i64::from(target.port),
                normalize_key_type(key_type),
                normalize_fingerprint(fingerprint_sha256),
            ],
            |row| row.get::<_, i64>(0),
        )?
        .is_some())
    }

    pub fn approve(
        &self,
        target: &SshKnownHostTarget,
        key_type: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        db::execute(
            "INSERT INTO ssh_known_hosts (
                host, port, key_type, fingerprint_sha256, added_at, last_used_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
             ON CONFLICT(host, port, key_type, fingerprint_sha256)
             DO UPDATE SET last_used_at = excluded.last_used_at",
            params![
                target.host,
                i64::from(target.port),
                normalize_key_type(key_type),
                normalize_fingerprint(fingerprint_sha256),
                now,
            ],
        )
        .map(|_| ())
    }

    pub fn note_approved_usage(
        &self,
        target: &SshKnownHostTarget,
        key_type: &str,
        fingerprint_sha256: &str,
    ) -> Result<()> {
        let now = utils::unix_timestamp_ms().min(i64::MAX as u64) as i64;
        db::execute(
            "UPDATE ssh_known_hosts
             SET last_used_at = ?1
             WHERE host = ?2 AND port = ?3 AND key_type = ?4 AND fingerprint_sha256 = ?5",
            params![
                now,
                target.host,
                i64::from(target.port),
                normalize_key_type(key_type),
                normalize_fingerprint(fingerprint_sha256),
            ],
        )
        .map(|_| ())
    }

    pub fn list_for_target(
        &self,
        target: &SshKnownHostTarget,
        key_type: &str,
    ) -> Result<Vec<SshKnownHostRecord>> {
        db::query_list(
            "SELECT host, port, key_type, fingerprint_sha256, added_at, last_used_at
             FROM ssh_known_hosts
             WHERE host = ?1 AND port = ?2 AND key_type = ?3
             ORDER BY last_used_at DESC, added_at DESC, id DESC",
            params![
                target.host,
                i64::from(target.port),
                normalize_key_type(key_type)
            ],
            |row| {
                Ok(SshKnownHostRecord {
                    host: row.get::<_, String>(0)?,
                    port: row.get::<_, u16>(1)?,
                    key_type: row.get::<_, String>(2)?,
                    fingerprint_sha256: row.get::<_, String>(3)?,
                    added_at: row.get::<_, i64>(4)?,
                    last_used_at: row.get::<_, i64>(5)?,
                })
            },
        )
    }
}

fn normalize_host(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

fn normalize_key_type(value: &str) -> String {
    value.trim().to_ascii_lowercase()
}

fn normalize_fingerprint(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return trimmed.to_string();
    }
    if trimmed.starts_with("SHA256:") {
        return trimmed.to_string();
    }
    format!("SHA256:{trimmed}")
}

#[allow(dead_code)]
fn require_fingerprint(value: &str) -> Result<String> {
    let fingerprint = normalize_fingerprint(value);
    if fingerprint.is_empty() {
        return Err(AppError::Other(
            "No SSH host key fingerprint is available".to_string(),
        ));
    }
    Ok(fingerprint)
}
