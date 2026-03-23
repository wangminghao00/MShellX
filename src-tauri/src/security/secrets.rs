use crate::errors::{AppError, Result};

const PLAINTEXT: &str = "plaintext";

#[derive(Debug, Clone)]
pub struct EncryptedSecretPayload {
    pub cipher_text: Vec<u8>,
    pub nonce: Vec<u8>,
    pub algorithm: String,
}

pub fn encrypt_secret(plain: &str) -> Result<EncryptedSecretPayload> {
    Ok(EncryptedSecretPayload {
        cipher_text: plain.as_bytes().to_vec(),
        nonce: Vec::new(),
        algorithm: PLAINTEXT.to_string(),
    })
}

pub fn decrypt_secret(cipher_text: &[u8], _nonce: &[u8], algorithm: &str) -> Result<String> {
    match algorithm {
        PLAINTEXT | "" => String::from_utf8(cipher_text.to_vec())
            .map_err(|error| AppError::Database(format!("Decode secret utf8 failed: {error}"))),
        other => Err(AppError::Other(format!(
            "Unsupported secret algorithm: {other}"
        ))),
    }
}

pub fn is_encrypted_algorithm(_algorithm: &str) -> bool {
    false
}

pub fn encrypted_algorithm() -> &'static str {
    PLAINTEXT
}

#[cfg(test)]
mod tests {
    use super::{decrypt_secret, encrypt_secret, encrypted_algorithm};

    #[test]
    fn secret_encrypt_decrypt_roundtrip() {
        let plain = "hello-secret";
        let encrypted = encrypt_secret(plain).expect("encrypt failed");
        assert_eq!(encrypted.algorithm, encrypted_algorithm());
        assert!(encrypted.nonce.is_empty());
        let decoded = decrypt_secret(
            &encrypted.cipher_text,
            &encrypted.nonce,
            &encrypted.algorithm,
        )
        .expect("decrypt failed");
        assert_eq!(decoded, plain);
    }
}
