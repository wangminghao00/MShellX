mod compression;
mod encodings;
mod messages;
mod pixel;
mod security;
mod session;
mod stream;
#[cfg(test)]
mod tests;
mod tls;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::errors::{AppError, Result};
use crate::services::vnc::{VncTrustStore, VncTrustTarget};

use super::config::VncSessionRequest;

pub(crate) use self::encodings::handle_framebuffer_update;
#[cfg(test)]
use self::encodings::{
    decode_tight_gradient, decode_tight_indexed_palette, decode_tight_mono_palette,
    fill_hextile_tile, fill_raw_rectangle, paint_hextile_subrect,
    parse_extended_desktop_size_payload, paint_raw_subrect, read_cursor_u8, read_zrle_tile,
};
#[cfg(test)]
use self::messages::key_to_keysym;
pub(crate) use self::messages::{
    handle_server_cut_text, handle_set_color_map_entries, send_framebuffer_update_request,
    send_set_desktop_size, send_set_encodings,
    write_client_cut_text, write_key_event, write_pointer_event,
};
use self::messages::{read_vnc_reason, send_set_pixel_format};
pub use self::pixel::PixelFormat;
#[cfg(test)]
use self::security::{encode_plain_auth_credentials, select_vencrypt_subtype};
use self::security::{perform_vnc_auth_33, perform_vnc_security, select_security_type};
pub use self::session::{VncSecurityMetadata, VncSessionInit};
pub use self::stream::VncStream;
pub use self::{compression::TightDecoder, compression::ZlibDecoder, compression::ZrleDecoder};

pub const VNC_ENCODING_RAW: i32 = 0;
pub const VNC_ENCODING_COPY_RECT: i32 = 1;
pub const VNC_ENCODING_RRE: i32 = 2;
pub const VNC_ENCODING_CORRE: i32 = 4;
pub const VNC_ENCODING_HEXTILE: i32 = 5;
pub const VNC_ENCODING_ZLIB: i32 = 6;
pub const VNC_ENCODING_TIGHT: i32 = 7;
pub const VNC_ENCODING_ZRLE: i32 = 16;
pub const VNC_ENCODING_COMPRESS_LEVEL_0: i32 = -256;
pub const VNC_ENCODING_QUALITY_LEVEL_0: i32 = -32;
pub const VNC_ENCODING_POINTER_POS: i32 = -232;
pub const VNC_ENCODING_CURSOR: i32 = -239;
pub const VNC_ENCODING_DESKTOP_SIZE: i32 = -223;
pub const VNC_ENCODING_EXTENDED_DESKTOP_SIZE: i32 = -308;
pub const VNC_ENCODING_LAST_RECT: i32 = -224;

const VNC_SECURITY_NONE: u8 = 1;
const VNC_SECURITY_VNC_AUTH: u8 = 2;
const VNC_SECURITY_RA2: u8 = 5;
const VNC_SECURITY_RA2NE: u8 = 6;
const VNC_SECURITY_RA256: u8 = 129;
const VNC_SECURITY_RANE256: u8 = 130;
const VNC_SECURITY_TIGHT: u8 = 16;
const VNC_SECURITY_VENCRYPT: u8 = 19;
const VNC_SECURITY_ARD: u8 = 30;
const VNC_SECURITY_MSLOGON_II: u8 = 113;
const VENCRYPT_VERSION_MAJOR: u8 = 0;
const VENCRYPT_VERSION_MINOR: u8 = 2;
const VENCRYPT_AUTH_PLAIN: u32 = 256;
const VENCRYPT_AUTH_TLS_NONE: u32 = 257;
const VENCRYPT_AUTH_TLS_VNC: u32 = 258;
const VENCRYPT_AUTH_TLS_PLAIN: u32 = 259;
const VENCRYPT_AUTH_X509_NONE: u32 = 260;
const VENCRYPT_AUTH_X509_VNC: u32 = 261;
const VENCRYPT_AUTH_X509_PLAIN: u32 = 262;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum VncRfbVersion {
    Rfb33,
    Rfb38,
}

pub async fn handshake_vnc(
    stream: TcpStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<VncSessionInit> {
    let mut stream = VncStream::Tcp { inner: stream };
    let mut version = [0_u8; 12];
    stream
        .read_exact(&mut version)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC version failed: {error}")))?;

    let version_text = String::from_utf8_lossy(&version).to_string();
    if !version_text.starts_with("RFB 003.") {
        return Err(AppError::Other(format!(
            "Unsupported VNC version banner: {}",
            version_text.trim()
        )));
    }

    let negotiated_version = parse_rfb_version(&version_text)?;
    let negotiated = if negotiated_version == VncRfbVersion::Rfb33 {
        b"RFB 003.003\n".to_vec()
    } else {
        b"RFB 003.008\n".to_vec()
    };
    stream
        .write_all(&negotiated)
        .await
        .map_err(|error| AppError::Other(format!("Write VNC version failed: {error}")))?;

    let security = if negotiated_version == VncRfbVersion::Rfb33 {
        let security_type = stream
            .read_u32()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC security type failed: {error}")))?;
        if security_type == 0 {
            let reason = read_vnc_reason(&mut stream)
                .await
                .unwrap_or_else(|_| "server reported no supported security types".to_string());
            return Err(AppError::Other(format!(
                "VNC server rejected connection: {reason}"
            )));
        }
        perform_vnc_auth_33(&mut stream, request, security_type, trust_store).await?
    } else {
        let count = stream
            .read_u8()
            .await
            .map_err(|error| AppError::Other(format!("Read VNC security count failed: {error}")))?;
        if count == 0 {
            let reason = read_vnc_reason(&mut stream).await?;
            return Err(AppError::Other(format!(
                "VNC server rejected connection: {reason}"
            )));
        }

        let mut security_types = vec![0_u8; usize::from(count)];
        stream
            .read_exact(&mut security_types)
            .await
            .map_err(|error| AppError::Other(format!("Read VNC security list failed: {error}")))?;

        let selected = select_security_type(
            &security_types,
            request.auth_mode,
            request.encryption_policy,
            request.connection.username.is_some(),
            request.connection.password.is_some(),
        )?;
        if selected == VNC_SECURITY_VNC_AUTH && request.connection.password.is_none() {
            return Err(AppError::Other(
                "Password required for VNC authentication".to_string(),
            ));
        }

        stream.write_u8(selected).await.map_err(|error| {
            AppError::Other(format!("Write VNC security selection failed: {error}"))
        })?;
        perform_vnc_security(&mut stream, request, selected, trust_store).await?
    };

    stream
        .write_u8(request.shared_flag())
        .await
        .map_err(|error| AppError::Other(format!("Write VNC shared flag failed: {error}")))?;

    let width = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC width failed: {error}")))?;
    let height = stream
        .read_u16()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC height failed: {error}")))?;

    let mut pixel_format = [0_u8; 16];
    stream
        .read_exact(&mut pixel_format)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC pixel format failed: {error}")))?;
    let server_pixel_format = PixelFormat::from_server_init(pixel_format);

    let name_len = stream.read_u32().await.map_err(|error| {
        AppError::Other(format!("Read VNC desktop name length failed: {error}"))
    })?;
    let mut name_bytes = vec![0_u8; name_len as usize];
    stream
        .read_exact(&mut name_bytes)
        .await
        .map_err(|error| AppError::Other(format!("Read VNC desktop name failed: {error}")))?;
    let name = String::from_utf8_lossy(&name_bytes).to_string();

    let requested_pixel_format = request.requested_pixel_format();
    send_set_pixel_format(&mut stream, &requested_pixel_format).await?;
    send_set_encodings(&mut stream, &request.requested_encodings()).await?;
    send_framebuffer_update_request(&mut stream, false, 0, 0, width, height).await?;

    let tls_metadata = stream.tls_metadata();
    let trust_observation = security.tls_server_name.as_ref().and_then(|server_name| {
        trust_store.take_observation(&VncTrustTarget::from_parts(
            request.connection.host.clone(),
            request.connection.port,
            Some(server_name.clone()),
        ))
    });
    let security_metadata = VncSecurityMetadata {
        transport: stream.transport_label().to_string(),
        security_label: security.label.clone(),
        tls_mode: request.encryption_policy.label().to_string(),
        tls_active: tls_metadata.is_some(),
        tls_server_name: security.tls_server_name,
        tls_protocol_version: tls_metadata
            .as_ref()
            .and_then(|metadata| metadata.protocol_version.clone()),
        tls_cipher_suite: tls_metadata
            .as_ref()
            .and_then(|metadata| metadata.cipher_suite.clone()),
        tls_validation: trust_observation
            .as_ref()
            .map(|item| item.validation.clone())
            .or_else(|| {
                tls_metadata
                    .as_ref()
                    .and_then(|metadata| metadata.validation.clone())
            }),
        peer_certificate_count: trust_observation
            .as_ref()
            .map(|item| item.peer_certificate_count)
            .or_else(|| {
                tls_metadata
                    .as_ref()
                    .map(|metadata| metadata.peer_certificate_count)
            })
            .unwrap_or(0),
        peer_certificate_fingerprint_sha256: trust_observation
            .as_ref()
            .map(|item| item.fingerprint_sha256.clone())
            .or_else(|| {
                tls_metadata
                    .as_ref()
                    .and_then(|metadata| metadata.peer_certificate_fingerprint_sha256.clone())
            }),
    };

    Ok(VncSessionInit {
        stream,
        width,
        height,
        name,
        security_label: security_metadata.security_label.clone(),
        pixel_format: requested_pixel_format,
        server_pixel_format,
        security: security_metadata,
    })
}

#[cfg(test)]
fn map_vnc_33_security_type_for_test(security_type: u32, reason: Option<&str>) -> Result<u32> {
    if security_type == 0 {
        return Err(AppError::Other(format!(
            "VNC server rejected connection: {}",
            reason.unwrap_or("server reported no supported security types")
        )));
    }
    Ok(security_type)
}

fn parse_rfb_version(version_text: &str) -> Result<VncRfbVersion> {
    match version_text.trim_end() {
        "RFB 003.003" => Ok(VncRfbVersion::Rfb33),
        text if text.starts_with("RFB 003.") => Ok(VncRfbVersion::Rfb38),
        other => Err(AppError::Other(format!(
            "Unsupported VNC version banner: {other}"
        ))),
    }
}

#[cfg(test)]
fn parse_rfb_version_for_test(version_text: &str) -> Result<VncRfbVersion> {
    parse_rfb_version(version_text)
}
