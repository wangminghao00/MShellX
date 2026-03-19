use std::sync::OnceLock;

use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{Key, XChaCha20Poly1305, XNonce};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::errors::{AppError, Result};

const ALGORITHM_XCHACHA20POLY1305: &str = "xchacha20poly1305";
const LEGACY_PLAINTEXT: &str = "legacy-plaintext";
const PLAINTEXT: &str = "plaintext";
const PORTABLE_MASTER_KEY_SEED: &str = "mshellx-portable-secret-key-v1";

static MASTER_KEY: OnceLock<[u8; 32]> = OnceLock::new();
static LEGACY_MASTER_KEY: OnceLock<[u8; 32]> = OnceLock::new();

#[derive(Debug, Clone)]
pub struct EncryptedSecretPayload {
    pub cipher_text: Vec<u8>,
    pub nonce: Vec<u8>,
    pub algorithm: String,
}

pub fn encrypt_secret(plain: &str) -> Result<EncryptedSecretPayload> {
    let key = master_key();
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&key));
    let nonce = generate_nonce();
    let cipher_text = cipher
        .encrypt(XNonce::from_slice(&nonce), plain.as_bytes())
        .map_err(|error| AppError::Other(format!("Encrypt secret failed: {error}")))?;

    Ok(EncryptedSecretPayload {
        cipher_text,
        nonce: nonce.to_vec(),
        algorithm: ALGORITHM_XCHACHA20POLY1305.to_string(),
    })
}

pub fn decrypt_secret(cipher_text: &[u8], nonce: &[u8], algorithm: &str) -> Result<String> {
    match algorithm {
        ALGORITHM_XCHACHA20POLY1305 => {
            if nonce.len() != 24 {
                return Err(AppError::Database(format!(
                    "Invalid nonce size for xchacha20poly1305: {}",
                    nonce.len()
                )));
            }

            match decrypt_with_key(cipher_text, nonce, master_key()) {
                Ok(plain) => decode_utf8_secret(plain),
                Err(primary_error) => match decrypt_with_key(cipher_text, nonce, legacy_master_key())
                {
                    Ok(plain) => decode_utf8_secret(plain),
                    Err(legacy_error) => Err(AppError::Other(format!(
                        "Decrypt secret failed (portable key: {primary_error}; legacy key: {legacy_error})"
                    ))),
                },
            }
        }
        LEGACY_PLAINTEXT | PLAINTEXT | "" => String::from_utf8(cipher_text.to_vec())
            .map_err(|error| AppError::Database(format!("Decode legacy secret failed: {error}"))),
        other => Err(AppError::Other(format!(
            "Unsupported secret algorithm: {other}"
        ))),
    }
}

pub fn is_encrypted_algorithm(algorithm: &str) -> bool {
    algorithm == ALGORITHM_XCHACHA20POLY1305
}

pub fn encrypted_algorithm() -> &'static str {
    ALGORITHM_XCHACHA20POLY1305
}

fn master_key() -> [u8; 32] {
    *MASTER_KEY.get_or_init(|| derive_key(resolve_master_key_material().as_bytes()))
}

fn legacy_master_key() -> [u8; 32] {
    *LEGACY_MASTER_KEY.get_or_init(|| derive_key(resolve_legacy_master_key_material().as_bytes()))
}

fn resolve_master_key_material() -> String {
    PORTABLE_MASTER_KEY_SEED.to_string()
}

fn resolve_legacy_master_key_material() -> String {
    if let Ok(value) = std::env::var("MSHELLX_SECRET_KEY") {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            return format!("mshellx-env-key:{trimmed}");
        }
    }
    let hostname = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_default();
    let username = std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_default();
    let exe = std::env::current_exe()
        .ok()
        .and_then(|path| path.to_str().map(str::to_string))
        .unwrap_or_default();

    format!(
        "mshellx-machine-key|{}|{}|{}|{}|{}",
        hostname,
        username,
        std::env::consts::OS,
        std::env::consts::ARCH,
        exe
    )
}

fn derive_key(material: &[u8]) -> [u8; 32] {
    let digest = Sha256::digest(material);
    let mut key = [0_u8; 32];
    key.copy_from_slice(&digest[..32]);
    key
}

fn decrypt_with_key(cipher_text: &[u8], nonce: &[u8], key: [u8; 32]) -> Result<Vec<u8>> {
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&key));
    cipher
        .decrypt(XNonce::from_slice(nonce), cipher_text)
        .map_err(|error| AppError::Other(format!("{error}")))
}

fn decode_utf8_secret(plain: Vec<u8>) -> Result<String> {
    String::from_utf8(plain)
        .map_err(|error| AppError::Database(format!("Decode secret utf8 failed: {error}")))
}

fn generate_nonce() -> [u8; 24] {
    let mut nonce = [0_u8; 24];
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    nonce[..16].copy_from_slice(a.as_bytes());
    nonce[16..].copy_from_slice(&b.as_bytes()[..8]);
    nonce
}

#[cfg(test)]
mod tests {
    use super::{decrypt_secret, encrypt_secret, encrypted_algorithm};

    #[test]
    fn secret_encrypt_decrypt_roundtrip() {
        let plain = "hello-secret";
        let encrypted = encrypt_secret(plain).expect("encrypt failed");
        assert_eq!(encrypted.algorithm, encrypted_algorithm());
        assert_eq!(encrypted.nonce.len(), 24);
        let decoded = decrypt_secret(
            &encrypted.cipher_text,
            &encrypted.nonce,
            &encrypted.algorithm,
        )
        .expect("decrypt failed");
        assert_eq!(decoded, plain);
    }
}
