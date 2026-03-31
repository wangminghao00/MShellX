use aes::cipher::{BlockEncrypt, KeyInit as AesKeyInit};
use aes::{Aes128, Aes256};
use des::cipher::{BlockCipherEncrypt, KeyInit};
use des::Des;
use eax::aead::generic_array::GenericArray;
use eax::aead::AeadInPlace;
use eax::Eax;
use md5::{Digest as Md5Digest, Md5};
use num_bigint::BigUint;
use rand::RngCore;
use rsa::pkcs1v15::Pkcs1v15Encrypt;
use rsa::traits::PublicKeyParts;
use rsa::{BigUint as RsaBigUint, RsaPrivateKey, RsaPublicKey};
use sha1::Sha1;
use sha2::Sha256;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};
use crate::services::vnc::{VncTrustStore, VncTrustTarget};

use super::super::messages::read_vnc_reason;
use super::super::VncSessionRequest;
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
    let key = prepare_des_key(password);
    let cipher = Des::new_from_slice(&key)
        .map_err(|error| AppError::Other(format!("Prepare VNC cipher failed: {error}")))?;
    let mut output = [0_u8; 16];
    for (index, chunk) in challenge.chunks(8).enumerate() {
        let mut block = des::cipher::Block::<Des>::default();
        block.copy_from_slice(chunk);
        cipher.encrypt_block(&mut block);
        output[index * 8..(index + 1) * 8].copy_from_slice(&block);
    }
    Ok(output)
}

pub(super) async fn perform_mslogonii_auth(
    stream: &mut VncStream,
    username: Option<&str>,
    password: Option<&str>,
) -> Result<String> {
    let username = username
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Other("UltraVNC MSLogon II requires a username".to_string()))?;
    let password = password.unwrap_or_default();

    let mut generator = [0_u8; 8];
    let mut modulus = [0_u8; 8];
    let mut server_public = [0_u8; 8];
    stream
        .read_exact(&mut generator)
        .await
        .map_err(|error| AppError::Other(format!("Read MSLogon II generator failed: {error}")))?;
    stream
        .read_exact(&mut modulus)
        .await
        .map_err(|error| AppError::Other(format!("Read MSLogon II modulus failed: {error}")))?;
    stream
        .read_exact(&mut server_public)
        .await
        .map_err(|error| AppError::Other(format!("Read MSLogon II public key failed: {error}")))?;

    let g = BigUint::from_bytes_le(&generator);
    let p = BigUint::from_bytes_le(&modulus);
    let a = BigUint::from_bytes_le(&server_public);
    if p == BigUint::from(0_u8) {
        return Err(AppError::Other(
            "UltraVNC MSLogon II sent an invalid Diffie-Hellman modulus".to_string(),
        ));
    }

    let b_secret = generate_private_exponent(8);
    let b_public = g.modpow(&b_secret, &p);
    let shared = a.modpow(&b_secret, &p);

    let b_bytes = to_padded_le_bytes(&b_public, 8)?;
    stream
        .write_all(&b_bytes)
        .await
        .map_err(|error| AppError::Other(format!("Write MSLogon II public key failed: {error}")))?;

    let shared_key = to_padded_le_bytes(&shared, 8)?;
    let user = fixed_ascii_buffer(username, 256, "UltraVNC username")?;
    let pass = fixed_ascii_buffer(password, 64, "UltraVNC password")?;
    let encrypted_user = des_cbc_encrypt(&shared_key, &user)?;
    let encrypted_pass = des_cbc_encrypt(&shared_key, &pass)?;

    stream
        .write_all(&encrypted_user)
        .await
        .map_err(|error| AppError::Other(format!("Write MSLogon II username failed: {error}")))?;
    stream
        .write_all(&encrypted_pass)
        .await
        .map_err(|error| AppError::Other(format!("Write MSLogon II password failed: {error}")))?;

    read_security_result(stream, "UltraVNC MSLogon II").await?;
    Ok("UltraVNC MSLogon II".to_string())
}

pub(super) async fn perform_apple_ard_auth(
    stream: &mut VncStream,
    username: Option<&str>,
    password: Option<&str>,
) -> Result<String> {
    let username = username
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Other("Apple ARD requires a username".to_string()))?;
    let password = password.unwrap_or_default();

    let generator = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read ARD generator failed: {error}")))?;
    let key_length = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read ARD key length failed: {error}")))?;
    if !(128..=1024).contains(&key_length) {
        return Err(AppError::Other(format!(
            "Apple ARD sent an unsupported Diffie-Hellman key length: {key_length}"
        )));
    }
    let key_length = usize::from(key_length);

    let mut modulus = vec![0_u8; key_length];
    let mut server_public = vec![0_u8; key_length];
    stream
        .read_exact(&mut modulus)
        .await
        .map_err(|error| AppError::Other(format!("Read ARD modulus failed: {error}")))?;
    stream
        .read_exact(&mut server_public)
        .await
        .map_err(|error| AppError::Other(format!("Read ARD public key failed: {error}")))?;

    let g = BigUint::from(generator);
    let p = BigUint::from_bytes_be(&modulus);
    let a = BigUint::from_bytes_be(&server_public);
    if p == BigUint::from(0_u8) {
        return Err(AppError::Other(
            "Apple ARD sent an invalid Diffie-Hellman modulus".to_string(),
        ));
    }

    let b_secret = generate_private_exponent(key_length);
    let b_public = g.modpow(&b_secret, &p);
    let shared = a.modpow(&b_secret, &p);

    let shared_key = derive_ard_aes_key(&shared, key_length)?;
    let credentials = ard_credentials_block(username, password)?;
    let encrypted = aes128_ecb_encrypt(&shared_key, &credentials)?;
    let b_bytes = to_padded_be_bytes(&b_public, key_length)?;

    stream
        .write_all(&encrypted)
        .await
        .map_err(|error| AppError::Other(format!("Write ARD credentials failed: {error}")))?;
    stream
        .write_all(&b_bytes)
        .await
        .map_err(|error| AppError::Other(format!("Write ARD public key failed: {error}")))?;

    read_security_result(stream, "Apple Remote Desktop Authentication").await?;
    Ok("Apple Remote Desktop Authentication".to_string())
}

pub(super) async fn perform_ra2ne_auth(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<String> {
    perform_ra2_rsa_aes_auth(stream, request, trust_store, false, 128).await
}

pub(super) async fn perform_ra2_auth(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<String> {
    perform_ra2_rsa_aes_auth(stream, request, trust_store, true, 128).await
}

pub(super) async fn perform_rane256_auth(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<String> {
    perform_ra2_rsa_aes_auth(stream, request, trust_store, false, 256).await
}

pub(super) async fn perform_ra256_auth(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<String> {
    perform_ra2_rsa_aes_auth(stream, request, trust_store, true, 256).await
}

async fn perform_ra2_rsa_aes_auth(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
    all_encrypted: bool,
    key_size_bits: usize,
) -> Result<String> {
    let auth_label = if all_encrypted {
        if key_size_bits == 256 {
            "RealVNC RA256"
        } else {
            "RealVNC RA2"
        }
    } else {
        if key_size_bits == 256 {
            "RealVNC RA2ne256"
        } else {
            "RealVNC RA2ne"
        }
    };
    let random_len = key_size_bits / 8;

    let server_key_bits = stream.read_u32().await.map_err(|error| {
        AppError::Other(format!("Read {auth_label} RSA key size failed: {error}"))
    })?;
    if !(1024..=8192).contains(&server_key_bits) {
        return Err(AppError::Other(format!(
            "{auth_label} server sent an unsupported RSA key size: {server_key_bits}"
        )));
    }

    let server_key_bytes = usize::try_from(server_key_bits.div_ceil(8)).map_err(|_| {
        AppError::Other(format!(
            "{auth_label} server key size exceeded local limits"
        ))
    })?;
    let mut server_n = vec![0_u8; server_key_bytes];
    let mut server_e = vec![0_u8; server_key_bytes];
    stream.read_exact(&mut server_n).await.map_err(|error| {
        AppError::Other(format!("Read {auth_label} server modulus failed: {error}"))
    })?;
    stream.read_exact(&mut server_e).await.map_err(|error| {
        AppError::Other(format!("Read {auth_label} server exponent failed: {error}"))
    })?;

    let fingerprint = rsa_aes_key_fingerprint(server_key_bits, &server_n, &server_e);
    let trust_target = VncTrustTarget::from_parts(
        request.connection.host.clone(),
        request.connection.port,
        None,
    );
    if !trust_store.is_approved(&trust_target, &fingerprint)? {
        trust_store.record_observation(
            &trust_target,
            &fingerprint,
            1,
            "rsa-aes-server-key-unapproved",
            Some(format!(
                "Approve the {auth_label} server key fingerprint and reconnect"
            )),
        );
        return Err(AppError::Other(format!(
            "{auth_label} server key is not approved for {}:{} . SHA-256: {}",
            request.connection.host, request.connection.port, fingerprint
        )));
    }
    let _ = trust_store.note_approved_usage(&trust_target, &fingerprint);

    let server_pub = RsaPublicKey::new(
        RsaBigUint::from_bytes_be(&server_n),
        RsaBigUint::from_bytes_be(&server_e),
    )
    .map_err(|error| {
        AppError::Other(format!(
            "Decode {auth_label} server RSA key failed: {error}"
        ))
    })?;

    let mut rng = rand::rngs::OsRng;
    let client_key = RsaPrivateKey::new(&mut rng, server_key_bits as usize).map_err(|error| {
        AppError::Other(format!(
            "Generate {auth_label} client RSA key failed: {error}"
        ))
    })?;
    let client_pub = RsaPublicKey::from(&client_key);
    let client_n = left_pad(client_pub.n().to_bytes_be(), server_key_bytes)?;
    let client_e = left_pad(client_pub.e().to_bytes_be(), server_key_bytes)?;

    stream.write_u32(server_key_bits).await.map_err(|error| {
        AppError::Other(format!(
            "Write {auth_label} client RSA key size failed: {error}"
        ))
    })?;
    stream.write_all(&client_n).await.map_err(|error| {
        AppError::Other(format!("Write {auth_label} client modulus failed: {error}"))
    })?;
    stream.write_all(&client_e).await.map_err(|error| {
        AppError::Other(format!(
            "Write {auth_label} client exponent failed: {error}"
        ))
    })?;

    let mut client_random = vec![0_u8; random_len];
    rng.fill_bytes(&mut client_random);
    let encrypted_client_random = server_pub
        .encrypt(&mut rng, Pkcs1v15Encrypt, &client_random)
        .map_err(|error| {
            AppError::Other(format!(
                "Encrypt {auth_label} client random failed: {error}"
            ))
        })?;
    let encrypted_client_random = left_pad(encrypted_client_random, server_key_bytes)?;
    stream
        .write_u16(server_key_bytes as u16)
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "Write {auth_label} encrypted random size failed: {error}"
            ))
        })?;
    stream
        .write_all(&encrypted_client_random)
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "Write {auth_label} encrypted client random failed: {error}"
            ))
        })?;

    let encrypted_server_random_len = stream.read_u16().await.map_err(|error| {
        AppError::Other(format!(
            "Read {auth_label} encrypted server random size failed: {error}"
        ))
    })?;
    let encrypted_server_random_len = usize::from(encrypted_server_random_len);
    let mut encrypted_server_random = vec![0_u8; encrypted_server_random_len];
    stream
        .read_exact(&mut encrypted_server_random)
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "Read {auth_label} encrypted server random failed: {error}"
            ))
        })?;
    let server_random = client_key
        .decrypt(Pkcs1v15Encrypt, &encrypted_server_random)
        .map_err(|error| {
            AppError::Other(format!(
                "Decrypt {auth_label} server random failed: {error}"
            ))
        })?;
    if server_random.len() != random_len {
        return Err(AppError::Other(format!(
            "{auth_label} server random had invalid size {}",
            server_random.len()
        )));
    }

    let in_key = rsa_aes_key_material(key_size_bits, &client_random, &server_random);
    let out_key = rsa_aes_key_material(key_size_bits, &server_random, &client_random);

    let client_hash = rsa_aes_hash(
        key_size_bits,
        server_key_bits,
        &client_n,
        &client_e,
        server_key_bits,
        &server_n,
        &server_e,
    );
    write_ra2_message(stream, &out_key, 0, &client_hash).await?;

    let server_hash = read_ra2_message(stream, &in_key, 0).await?;
    let expected_server_hash = rsa_aes_hash(
        key_size_bits,
        server_key_bits,
        &server_n,
        &server_e,
        server_key_bits,
        &client_n,
        &client_e,
    );
    if server_hash != expected_server_hash {
        return Err(AppError::Other(format!(
            "{auth_label} server identity hash did not match the negotiated RSA keys"
        )));
    }

    let subtype = read_ra2_message(stream, &in_key, 1).await?;
    if subtype.len() != 1 {
        return Err(AppError::Other(format!(
            "{auth_label} sent an invalid subtype payload"
        )));
    }

    let credentials = match subtype[0] {
        1 => build_ra2_userpass_credentials(
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )?,
        2 => build_ra2_password_credentials(request.connection.password.as_deref())?,
        other => {
            return Err(AppError::Other(format!(
                "{auth_label} server requested unsupported subtype {other}"
            )))
        }
    };
    write_ra2_message(stream, &out_key, 1, &credentials).await?;
    if all_encrypted {
        let upgraded = std::mem::replace(stream, VncStream::Closed);
        *stream = upgraded.upgrade_to_ra2_stream(in_key, out_key, 2, 2);
        read_security_result(stream, auth_label).await?;
        Ok(auth_label.to_string())
    } else {
        read_security_result(stream, auth_label).await?;
        Ok(auth_label.to_string())
    }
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

fn prepare_des_key(password: &str) -> [u8; 8] {
    let mut key = [0_u8; 8];
    for (index, byte) in password.as_bytes().iter().take(8).enumerate() {
        key[index] = byte.reverse_bits();
    }
    key
}

fn fix_des_odd_parity(key: &mut [u8; 8]) {
    for byte in key.iter_mut() {
        if byte.count_ones() % 2 == 0 {
            *byte ^= 1;
        }
    }
}

fn des_cbc_encrypt(key_material: &[u8; 8], plaintext: &[u8]) -> Result<Vec<u8>> {
    if plaintext.len() % 8 != 0 {
        return Err(AppError::Other(
            "DES CBC plaintext length must be aligned to 8 bytes".to_string(),
        ));
    }
    let mut key = [0_u8; 8];
    for (index, byte) in key_material.iter().enumerate() {
        key[index] = byte.reverse_bits();
    }
    fix_des_odd_parity(&mut key);
    let iv = key;
    let cipher = Des::new_from_slice(&key)
        .map_err(|error| AppError::Other(format!("Prepare DES CBC cipher failed: {error}")))?;

    let mut previous = iv;
    let mut encrypted = Vec::with_capacity(plaintext.len());
    for chunk in plaintext.chunks(8) {
        let mut block = des::cipher::Block::<Des>::default();
        for index in 0..8 {
            block[index] = chunk[index] ^ previous[index];
        }
        cipher.encrypt_block(&mut block);
        encrypted.extend_from_slice(&block);
        previous.copy_from_slice(&block);
    }
    Ok(encrypted)
}

fn fixed_ascii_buffer(value: &str, len: usize, label: &str) -> Result<Vec<u8>> {
    let bytes = value.as_bytes();
    if bytes.len() > len {
        return Err(AppError::Other(format!(
            "{label} exceeds the protocol limit of {len} bytes"
        )));
    }
    let mut buffer = vec![0_u8; len];
    buffer[..bytes.len()].copy_from_slice(bytes);
    Ok(buffer)
}

fn generate_private_exponent(len: usize) -> BigUint {
    let mut bytes = vec![0_u8; len.max(1)];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    bytes[0] |= 1;
    BigUint::from_bytes_be(&bytes)
}

fn to_padded_le_bytes(value: &BigUint, len: usize) -> Result<[u8; 8]> {
    if len != 8 {
        return Err(AppError::Other(
            "Expected an 8-byte little-endian Diffie-Hellman value".to_string(),
        ));
    }
    let mut output = [0_u8; 8];
    let bytes = value.to_bytes_le();
    if bytes.len() > 8 {
        return Err(AppError::Other(
            "Diffie-Hellman value exceeded the expected 8-byte size".to_string(),
        ));
    }
    output[..bytes.len()].copy_from_slice(&bytes);
    Ok(output)
}

fn to_padded_be_bytes(value: &BigUint, len: usize) -> Result<Vec<u8>> {
    let bytes = value.to_bytes_be();
    if bytes.len() > len {
        return Err(AppError::Other(format!(
            "Diffie-Hellman value exceeded the expected {len}-byte size"
        )));
    }
    let mut output = vec![0_u8; len];
    output[len - bytes.len()..].copy_from_slice(&bytes);
    Ok(output)
}

fn derive_ard_aes_key(shared: &BigUint, key_length: usize) -> Result<[u8; 16]> {
    let mut shared_bytes = to_padded_be_bytes(shared, key_length)?;
    let digest = Md5::digest(&shared_bytes);
    shared_bytes.fill(0);
    let mut key = [0_u8; 16];
    key.copy_from_slice(&digest[..16]);
    Ok(key)
}

fn ard_credentials_block(username: &str, password: &str) -> Result<Vec<u8>> {
    if username.as_bytes().len() >= 64 {
        return Err(AppError::Other(
            "Apple ARD username exceeds the 63-byte protocol limit".to_string(),
        ));
    }
    if password.as_bytes().len() >= 64 {
        return Err(AppError::Other(
            "Apple ARD password exceeds the 63-byte protocol limit".to_string(),
        ));
    }

    let mut buffer = vec![0_u8; 128];
    let username_bytes = username.as_bytes();
    let password_bytes = password.as_bytes();
    buffer[..username_bytes.len()].copy_from_slice(username_bytes);
    buffer[64..64 + password_bytes.len()].copy_from_slice(password_bytes);
    Ok(buffer)
}

fn aes128_ecb_encrypt(key: &[u8; 16], plaintext: &[u8]) -> Result<Vec<u8>> {
    if plaintext.len() % 16 != 0 {
        return Err(AppError::Other(
            "AES ECB plaintext length must be aligned to 16 bytes".to_string(),
        ));
    }
    let cipher = Aes128::new_from_slice(key)
        .map_err(|error| AppError::Other(format!("Prepare AES cipher failed: {error}")))?;
    let mut encrypted = plaintext.to_vec();
    for chunk in encrypted.chunks_mut(16) {
        let mut block = aes::cipher::Block::<Aes128>::default();
        block.copy_from_slice(chunk);
        cipher.encrypt_block(&mut block);
        chunk.copy_from_slice(&block);
    }
    Ok(encrypted)
}

fn rsa_aes_key_fingerprint(key_bits: u32, modulus: &[u8], exponent: &[u8]) -> String {
    use sha2::{Digest, Sha256};

    let mut bytes = Vec::with_capacity(4 + modulus.len() + exponent.len());
    bytes.extend_from_slice(&key_bits.to_be_bytes());
    bytes.extend_from_slice(modulus);
    bytes.extend_from_slice(exponent);
    let digest = Sha256::digest(&bytes);
    digest
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

fn left_pad(mut bytes: Vec<u8>, len: usize) -> Result<Vec<u8>> {
    if bytes.len() > len {
        return Err(AppError::Other(format!(
            "RSA value exceeded expected size {len} bytes"
        )));
    }
    if bytes.len() == len {
        return Ok(bytes);
    }
    let mut output = vec![0_u8; len];
    output[len - bytes.len()..].swap_with_slice(bytes.as_mut_slice());
    Ok(output)
}

fn rsa_aes_key_material(key_size_bits: usize, prefix: &[u8], suffix: &[u8]) -> Vec<u8> {
    if key_size_bits == 256 {
        let mut hasher = Sha256::new();
        hasher.update(prefix);
        hasher.update(suffix);
        hasher.finalize().to_vec()
    } else {
        let mut hasher = Sha1::new();
        hasher.update(prefix);
        hasher.update(suffix);
        hasher.finalize()[..16].to_vec()
    }
}

fn rsa_aes_hash(
    key_size_bits: usize,
    key_a_bits: u32,
    key_a_n: &[u8],
    key_a_e: &[u8],
    key_b_bits: u32,
    key_b_n: &[u8],
    key_b_e: &[u8],
) -> Vec<u8> {
    if key_size_bits == 256 {
        let mut hasher = Sha256::new();
        hasher.update(key_a_bits.to_be_bytes());
        hasher.update(key_a_n);
        hasher.update(key_a_e);
        hasher.update(key_b_bits.to_be_bytes());
        hasher.update(key_b_n);
        hasher.update(key_b_e);
        hasher.finalize().to_vec()
    } else {
        let mut hasher = Sha1::new();
        hasher.update(key_a_bits.to_be_bytes());
        hasher.update(key_a_n);
        hasher.update(key_a_e);
        hasher.update(key_b_bits.to_be_bytes());
        hasher.update(key_b_n);
        hasher.update(key_b_e);
        hasher.finalize().to_vec()
    }
}

async fn write_ra2_message(
    stream: &mut VncStream,
    key: &[u8],
    counter: u16,
    payload: &[u8],
) -> Result<()> {
    let ciphertext = encrypt_ra2_payload(key, counter, payload)?;
    stream
        .write_u16(payload.len() as u16)
        .await
        .map_err(|error| AppError::Other(format!("Write RA2ne payload length failed: {error}")))?;
    stream
        .write_all(&ciphertext)
        .await
        .map_err(|error| AppError::Other(format!("Write RA2ne ciphertext failed: {error}")))?;
    Ok(())
}

async fn read_ra2_message(stream: &mut VncStream, key: &[u8], counter: u16) -> Result<Vec<u8>> {
    let length =
        usize::from(stream.read_u16().await.map_err(|error| {
            AppError::Other(format!("Read RA2ne payload length failed: {error}"))
        })?);
    let mut ciphertext = vec![0_u8; length];
    let mut tag = [0_u8; 16];
    stream
        .read_exact(&mut ciphertext)
        .await
        .map_err(|error| AppError::Other(format!("Read RA2ne ciphertext failed: {error}")))?;
    stream.read_exact(&mut tag).await.map_err(|error| {
        AppError::Other(format!("Read RA2ne authentication tag failed: {error}"))
    })?;
    ciphertext.extend_from_slice(&tag);
    decrypt_ra2_payload(key, counter, &ciphertext)
}

fn encrypt_ra2_payload(key: &[u8], counter: u16, plaintext: &[u8]) -> Result<Vec<u8>> {
    let nonce = ra2_nonce(counter);
    let nonce = GenericArray::from_slice(&nonce);

    if key.len() == 32 {
        type Aes256Eax = Eax<Aes256>;
        let cipher = Aes256Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 EAX-256 cipher failed: {error}"))
        })?;
        let mut ciphertext = plaintext.to_vec();
        let tag = cipher
            .encrypt_in_place_detached(nonce, b"", &mut ciphertext)
            .map_err(|error| AppError::Other(format!("Encrypt RA2 payload failed: {error}")))?;
        ciphertext.extend_from_slice(tag.as_slice());
        Ok(ciphertext)
    } else {
        type Aes128Eax = Eax<Aes128>;
        let cipher = Aes128Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 EAX-128 cipher failed: {error}"))
        })?;
        let mut ciphertext = plaintext.to_vec();
        let tag = cipher
            .encrypt_in_place_detached(nonce, b"", &mut ciphertext)
            .map_err(|error| AppError::Other(format!("Encrypt RA2 payload failed: {error}")))?;
        ciphertext.extend_from_slice(tag.as_slice());
        Ok(ciphertext)
    }
}

fn decrypt_ra2_payload(key: &[u8], counter: u16, packet: &[u8]) -> Result<Vec<u8>> {
    if packet.len() < 16 {
        return Err(AppError::Other(
            "RealVNC RSA-AES packet is shorter than the authentication tag".to_string(),
        ));
    }
    let nonce = ra2_nonce(counter);
    let nonce = GenericArray::from_slice(&nonce);
    let tag_offset = packet.len() - 16;
    let mut ciphertext = packet[..tag_offset].to_vec();
    let tag = GenericArray::from_slice(&packet[tag_offset..]);

    if key.len() == 32 {
        type Aes256Eax = Eax<Aes256>;
        let cipher = Aes256Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 EAX-256 cipher failed: {error}"))
        })?;
        cipher
            .decrypt_in_place_detached(nonce, b"", &mut ciphertext, tag)
            .map_err(|_| {
                AppError::Other(
                    "RealVNC RSA-AES authentication tag verification failed".to_string(),
                )
            })?;
    } else {
        type Aes128Eax = Eax<Aes128>;
        let cipher = Aes128Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 EAX-128 cipher failed: {error}"))
        })?;
        cipher
            .decrypt_in_place_detached(nonce, b"", &mut ciphertext, tag)
            .map_err(|_| {
                AppError::Other(
                    "RealVNC RSA-AES authentication tag verification failed".to_string(),
                )
            })?;
    }

    Ok(ciphertext)
}

fn ra2_nonce(counter: u16) -> [u8; 16] {
    let mut nonce = [0_u8; 16];
    nonce[0..2].copy_from_slice(&counter.to_le_bytes());
    nonce
}

fn build_ra2_userpass_credentials(
    username: Option<&str>,
    password: Option<&str>,
) -> Result<Vec<u8>> {
    let username = username
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Other("RealVNC RA2ne requires a username".to_string()))?;
    let password = password.unwrap_or_default();
    if username.as_bytes().len() > u8::MAX as usize {
        return Err(AppError::Other(
            "RealVNC RA2ne username exceeds the 255-byte protocol limit".to_string(),
        ));
    }
    if password.as_bytes().len() > u8::MAX as usize {
        return Err(AppError::Other(
            "RealVNC RA2ne password exceeds the 255-byte protocol limit".to_string(),
        ));
    }
    let mut payload = Vec::with_capacity(2 + username.len() + password.len());
    payload.push(username.len() as u8);
    payload.extend_from_slice(username.as_bytes());
    payload.push(password.len() as u8);
    payload.extend_from_slice(password.as_bytes());
    Ok(payload)
}

fn build_ra2_password_credentials(password: Option<&str>) -> Result<Vec<u8>> {
    let password = password.unwrap_or_default();
    if password.as_bytes().len() > u8::MAX as usize {
        return Err(AppError::Other(
            "RealVNC RA2 password exceeds the 255-byte protocol limit".to_string(),
        ));
    }
    let mut payload = Vec::with_capacity(1 + password.len());
    payload.push(password.len() as u8);
    payload.extend_from_slice(password.as_bytes());
    Ok(payload)
}

#[cfg(test)]
mod tests {
    use super::{
        ard_credentials_block, build_ra2_password_credentials, build_ra2_userpass_credentials,
        ra2_nonce, rsa_aes_key_fingerprint,
    };

    #[test]
    fn ra2_userpass_credentials_encode_lengths_and_bytes() {
        let payload = build_ra2_userpass_credentials(Some("alice"), Some("secret"))
            .expect("credentials should encode");

        assert_eq!(payload[0], 5);
        assert_eq!(&payload[1..6], b"alice");
        assert_eq!(payload[6], 6);
        assert_eq!(&payload[7..], b"secret");
    }

    #[test]
    fn ra2_password_credentials_encode_length_prefix() {
        let payload = build_ra2_password_credentials(Some("pw")).expect("password should encode");

        assert_eq!(payload, vec![2, b'p', b'w']);
    }

    #[test]
    fn ard_credentials_block_places_username_and_password_in_fixed_slots() {
        let payload =
            ard_credentials_block("operator", "hunter2").expect("ard credentials should encode");

        assert_eq!(payload.len(), 128);
        assert_eq!(&payload[..8], b"operator");
        assert_eq!(&payload[64..71], b"hunter2");
    }

    #[test]
    fn ra2_nonce_uses_little_endian_counter() {
        let nonce = ra2_nonce(0x1234);

        assert_eq!(nonce[0], 0x34);
        assert_eq!(nonce[1], 0x12);
        assert!(nonce[2..].iter().all(|value| *value == 0));
    }

    #[test]
    fn rsa_aes_key_fingerprint_is_stable_for_same_key_material() {
        let a = rsa_aes_key_fingerprint(1024, &[1, 2, 3], &[1, 0, 1]);
        let b = rsa_aes_key_fingerprint(1024, &[1, 2, 3], &[1, 0, 1]);
        let c = rsa_aes_key_fingerprint(1024, &[1, 2, 4], &[1, 0, 1]);

        assert_eq!(a, b);
        assert_ne!(a, c);
    }
}
