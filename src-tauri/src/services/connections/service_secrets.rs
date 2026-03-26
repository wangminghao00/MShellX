use rusqlite::params;

use super::ConnectionService;
use crate::db;
use crate::errors::{AppError, Result};
use crate::security::secrets;
use crate::types::ConnectionConfigNodeDto;

impl ConnectionService {
    pub(super) fn resolve_secret_for_profile(
        &self,
        payload: Option<String>,
        secret_ref: Option<&str>,
    ) -> Result<String> {
        if let Some(payload) = payload {
            return Ok(payload);
        }
        if let Some(secret_ref) = secret_ref {
            if let Some(value) = load_secret(secret_ref)? {
                return Ok(value);
            }
        }
        Ok(String::new())
    }

    pub(super) fn hydrate_config_secrets(
        &self,
        mut config: ConnectionConfigNodeDto,
    ) -> Result<ConnectionConfigNodeDto> {
        let refs = self.load_profile_secret_refs(&config.id)?;
        if config.password.trim().is_empty() {
            config.password = load_secret_or_default(refs.password_secret_ref.as_deref())?;
        }
        if config.private_key.trim().is_empty() {
            config.private_key = load_secret_or_default(refs.private_key_secret_ref.as_deref())?;
        }
        if config.private_key_passphrase.trim().is_empty() {
            config.private_key_passphrase =
                load_secret_or_default(refs.private_key_passphrase_secret_ref.as_deref())?;
        }
        if config.proxy_password.trim().is_empty() {
            config.proxy_password =
                load_secret_or_default(refs.proxy_password_secret_ref.as_deref())?;
        }
        if config.relay_token.trim().is_empty() {
            config.relay_token = load_secret_or_default(refs.relay_token_secret_ref.as_deref())?;
        }
        if config.webrtc_access_token.trim().is_empty() {
            config.webrtc_access_token =
                load_secret_or_default(refs.webrtc_access_token_secret_ref.as_deref())?;
        }
        let vnc_secret_refs = config.vnc.secret_refs.clone();
        for (key, secret_ref) in vnc_secret_refs {
            let is_missing = config
                .vnc
                .params
                .get(&key)
                .map(|value| match value {
                    serde_json::Value::String(current) => current.trim().is_empty(),
                    _ => false,
                })
                .unwrap_or(true);
            if !is_missing {
                continue;
            }
            let secret = load_secret_or_default(Some(secret_ref.as_str()))?;
            config
                .vnc
                .params
                .insert(key, serde_json::Value::String(secret));
        }
        Ok(config)
    }

    pub(super) fn load_profile_secret_refs(&self, node_id: &str) -> Result<ProfileSecretRefsRow> {
        let row = db::query_optional(
            "SELECT ap.password_secret_ref,
                    ap.private_key_secret_ref,
                    ap.private_key_passphrase_secret_ref,
                    tp.proxy_secret_ref,
                    tp.relay_token_secret_ref,
                    wre.access_token_secret_ref
             FROM connection_profiles p
             LEFT JOIN profile_auth_policy ap ON ap.profile_id = p.profile_id
             LEFT JOIN profile_transport_policy tp ON tp.profile_id = p.profile_id
             LEFT JOIN profile_webrtc_ext wre ON wre.profile_id = p.profile_id
             WHERE p.node_id = ?1",
            params![node_id],
            |row| {
                Ok(ProfileSecretRefsRow {
                    password_secret_ref: optional_secret_ref(row.get::<_, String>(0)?),
                    private_key_secret_ref: optional_secret_ref(row.get::<_, String>(1)?),
                    private_key_passphrase_secret_ref: optional_secret_ref(
                        row.get::<_, String>(2)?,
                    ),
                    proxy_password_secret_ref: optional_secret_ref(row.get::<_, String>(3)?),
                    relay_token_secret_ref: optional_secret_ref(row.get::<_, String>(4)?),
                    webrtc_access_token_secret_ref: row
                        .get::<_, Option<String>>(5)?
                        .and_then(optional_secret_ref),
                })
            },
        )?;
        if let Some(row) = row {
            return Ok(row.with_fallback(node_id));
        }

        Ok(ProfileSecretRefsRow {
            password_secret_ref: Some(format!("{node_id}:password")),
            private_key_secret_ref: Some(format!("{node_id}:private_key")),
            private_key_passphrase_secret_ref: Some(format!("{node_id}:private_key_passphrase")),
            proxy_password_secret_ref: Some(format!("{node_id}:proxy_password")),
            relay_token_secret_ref: Some(format!("{node_id}:relay_token")),
            webrtc_access_token_secret_ref: Some(format!("{node_id}:webrtc_access_token")),
        })
    }
}

#[derive(Debug, Clone)]
pub(super) struct ProfileSecretRefsRow {
    pub password_secret_ref: Option<String>,
    pub private_key_secret_ref: Option<String>,
    pub private_key_passphrase_secret_ref: Option<String>,
    pub proxy_password_secret_ref: Option<String>,
    pub relay_token_secret_ref: Option<String>,
    pub webrtc_access_token_secret_ref: Option<String>,
}

impl ProfileSecretRefsRow {
    fn with_fallback(mut self, node_id: &str) -> Self {
        if self.password_secret_ref.is_none() {
            self.password_secret_ref = Some(format!("{node_id}:password"));
        }
        if self.private_key_secret_ref.is_none() {
            self.private_key_secret_ref = Some(format!("{node_id}:private_key"));
        }
        if self.private_key_passphrase_secret_ref.is_none() {
            self.private_key_passphrase_secret_ref =
                Some(format!("{node_id}:private_key_passphrase"));
        }
        if self.proxy_password_secret_ref.is_none() {
            self.proxy_password_secret_ref = Some(format!("{node_id}:proxy_password"));
        }
        if self.relay_token_secret_ref.is_none() {
            self.relay_token_secret_ref = Some(format!("{node_id}:relay_token"));
        }
        if self.webrtc_access_token_secret_ref.is_none() {
            self.webrtc_access_token_secret_ref =
                Some(format!("{node_id}:webrtc_access_token"));
        }
        self
    }
}

fn optional_secret_ref(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn load_secret_or_default(secret_ref: Option<&str>) -> Result<String> {
    if let Some(secret_ref) = secret_ref {
        if let Some(value) = load_secret(secret_ref)? {
            return Ok(value);
        }
    }
    Ok(String::new())
}

fn load_secret(secret_ref: &str) -> Result<Option<String>> {
    let row = db::query_optional(
        "SELECT cipher_text, nonce, algorithm FROM secrets_store WHERE secret_ref = ?1",
        params![secret_ref],
        |row| {
            Ok((
                row.get::<_, Vec<u8>>(0)?,
                row.get::<_, Vec<u8>>(1)?,
                row.get::<_, String>(2)?,
            ))
        },
    )?;
    let Some((cipher_text, nonce, algorithm)) = row else {
        return Ok(None);
    };

    secrets::decrypt_secret(&cipher_text, &nonce, &algorithm)
        .map(Some)
        .map_err(|error| {
            AppError::Database(format!(
                "Decode secret value failed for ref {secret_ref}: {error}"
            ))
        })
}

pub(super) fn upsert_secret_tx(
    tx: &db::DbTx<'_>,
    secret_ref: &str,
    plain: &str,
    now: i64,
) -> Result<()> {
    if plain.trim().is_empty() {
        return Ok(());
    }
    let encrypted = secrets::encrypt_secret(plain)?;

    db::tx_execute(
        tx,
        "INSERT INTO secrets_store (secret_ref, scope, cipher_text, nonce, algorithm, created_at, updated_at)
         VALUES (?1, 'profile', ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT(secret_ref) DO UPDATE SET
            cipher_text = excluded.cipher_text,
            nonce = excluded.nonce,
            algorithm = excluded.algorithm,
            updated_at = excluded.updated_at",
        params![
            secret_ref,
            encrypted.cipher_text,
            encrypted.nonce,
            encrypted.algorithm,
            now
        ],
    )?;
    Ok(())
}
