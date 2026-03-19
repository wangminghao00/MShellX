use des::cipher::{Block, BlockCipherEncrypt, KeyInit};
use des::Des;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};

use super::super::messages::read_vnc_reason;
use super::super::VncStream;
use super::VncSecurityOutcome;

pub(super) fn encode_plain_auth_credentials(
    username: Option<&str>,
    password: Option<&str>,
) -> Result<Vec<u8>> {
    let username = username
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            AppError::Other(
                "VNC server requires username/password auth, but no username is configured"
                    .to_string(),
            )
        })?;
    let password = password.unwrap_or_default();

    let username_bytes = username.as_bytes();
    let password_bytes = password.as_bytes();
    if username_bytes.len() > u32::MAX as usize || password_bytes.len() > u32::MAX as usize {
        return Err(AppError::Other(
            "VNC username/password auth payload exceeds protocol limits".to_string(),
        ));
    }

    let mut payload = Vec::with_capacity(8 + username_bytes.len() + password_bytes.len());
    payload.extend_from_slice(&(username_bytes.len() as u32).to_be_bytes());
    payload.extend_from_slice(&(password_bytes.len() as u32).to_be_bytes());
    payload.extend_from_slice(username_bytes);
    payload.extend_from_slice(password_bytes);
    Ok(payload)
}

pub(super) fn encrypt_vnc_challenge(password: &str, challenge: &[u8; 16]) -> Result<[u8; 16]> {
    let mut key = [0_u8; 8];
    for (index, byte) in password.as_bytes().iter().take(8).enumerate() {
        key[index] = byte.reverse_bits();
    }
    let cipher = Des::new_from_slice(&key)
        .map_err(|error| AppError::Other(format!("Prepare VNC cipher failed: {error}")))?;
    let mut output = [0_u8; 16];
    for (index, chunk) in challenge.chunks(8).enumerate() {
        let mut block = Block::<Des>::default();
        block.copy_from_slice(chunk);
        cipher.encrypt_block(&mut block);
        output[index * 8..(index + 1) * 8].copy_from_slice(&block);
    }
    Ok(output)
}

pub(super) async fn perform_plain_auth(
    stream: &mut VncStream,
    username: Option<&str>,
    password: Option<&str>,
) -> Result<String> {
    let payload = encode_plain_auth_credentials(username, password)?;
    stream.write_all(&payload).await.map_err(|error| {
        AppError::Other(format!("Write VNC Plain auth payload failed: {error}"))
    })?;
    read_security_result(stream, "VNC Plain Authentication").await?;
    Ok("VNC Plain Authentication".to_string())
}

pub(super) async fn read_security_result(
    stream: &mut VncStream,
    label: &str,
) -> Result<VncSecurityOutcome> {
    let status = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC security result failed: {error}")))?;
    if status == 0 {
        Ok(VncSecurityOutcome {
            label: label.to_string(),
            ..VncSecurityOutcome::default()
        })
    } else {
        let reason = read_vnc_reason(stream)
            .await
            .unwrap_or_else(|_| "unknown failure".to_string());
        Err(AppError::Other(format!(
            "VNC authentication failed: {reason}"
        )))
    }
}

pub(super) async fn perform_vnc_auth_challenge(
    stream: &mut VncStream,
    password: Option<&str>,
) -> Result<String> {
    let password =
        password.ok_or_else(|| AppError::Other("VNC password is required".to_string()))?;
    let mut challenge = [0_u8; 16];
    stream
        .read_exact(&mut challenge)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC challenge failed: {error}")))?;

    let response = encrypt_vnc_challenge(password, &challenge)?;
    stream
        .write_all(&response)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC auth response failed: {error}")))?;

    let status = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC auth status failed: {error}")))?;
    if status == 0 {
        Ok("VNC Authentication".to_string())
    } else {
        let reason = read_vnc_reason(stream)
            .await
            .unwrap_or_else(|_| "authentication rejected".to_string());
        Err(AppError::Other(format!(
            "VNC authentication failed: {reason}"
        )))
    }
}
