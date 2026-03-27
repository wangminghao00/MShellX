use aes::{Aes128, Aes256};
use eax::aead::generic_array::GenericArray;
use eax::aead::{AeadInPlace, KeyInit};
use eax::Eax;
use pin_project_lite::pin_project;
use rustls::pki_types::ServerName;
use std::pin::Pin;
use std::task::{Context, Poll};
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio::net::TcpStream;
use tokio_rustls::client::TlsStream;

use crate::errors::{AppError, Result};
use crate::services::vnc::{VncTrustStore, VncTrustTarget};

use super::security::VncTlsConnectionMetadata;
use super::tls::{build_tls_connector, sha256_fingerprint};

pin_project! {
    #[project = VncStreamProj]
    #[derive(Debug)]
    pub enum VncStream {
        Closed,
        Tcp {
            #[pin]
            inner: TcpStream,
        },
        Tls {
            #[pin]
            inner: TlsStream<TcpStream>,
        },
        Ra2 {
            #[pin]
            inner: Box<VncStream>,
            state: Ra2StreamState,
        },
    }
}

const RA2_MAX_MESSAGE_SIZE: usize = 8192;

#[derive(Debug)]
struct Ra2StreamState {
    read_key: Vec<u8>,
    write_key: Vec<u8>,
    read_counter: u16,
    write_counter: u16,
    read_plaintext: Vec<u8>,
    read_plaintext_offset: usize,
    read_header: [u8; 2],
    read_header_filled: usize,
    read_ciphertext: Vec<u8>,
    read_ciphertext_filled: usize,
    pending_packet: Vec<u8>,
    pending_packet_offset: usize,
    pending_plaintext_len: usize,
    pending_plaintext_reported: bool,
}

impl Ra2StreamState {
    fn new(read_key: Vec<u8>, write_key: Vec<u8>, read_counter: u16, write_counter: u16) -> Self {
        Self {
            read_key,
            write_key,
            read_counter,
            write_counter,
            read_plaintext: Vec::new(),
            read_plaintext_offset: 0,
            read_header: [0_u8; 2],
            read_header_filled: 0,
            read_ciphertext: Vec::new(),
            read_ciphertext_filled: 0,
            pending_packet: Vec::new(),
            pending_packet_offset: 0,
            pending_plaintext_len: 0,
            pending_plaintext_reported: false,
        }
    }
}

impl AsyncRead for VncStream {
    fn poll_read(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Err(std::io::Error::new(
                std::io::ErrorKind::BrokenPipe,
                "VNC stream is closed",
            ))),
            VncStreamProj::Tcp { inner } => inner.poll_read(cx, buf),
            VncStreamProj::Tls { inner } => inner.poll_read(cx, buf),
            VncStreamProj::Ra2 { mut inner, state } => {
                if buf.remaining() == 0 {
                    return Poll::Ready(Ok(()));
                }

                loop {
                    if state.read_plaintext_offset < state.read_plaintext.len() {
                        let remaining = state.read_plaintext.len() - state.read_plaintext_offset;
                        let count = remaining.min(buf.remaining());
                        buf.put_slice(
                            &state.read_plaintext
                                [state.read_plaintext_offset..state.read_plaintext_offset + count],
                        );
                        state.read_plaintext_offset += count;
                        if state.read_plaintext_offset >= state.read_plaintext.len() {
                            state.read_plaintext.clear();
                            state.read_plaintext_offset = 0;
                        }
                        return Poll::Ready(Ok(()));
                    }

                    match poll_fill_ra2_plaintext(inner.as_mut(), state, cx) {
                        Poll::Ready(Ok(())) => continue,
                        Poll::Ready(Err(error)) => return Poll::Ready(Err(error)),
                        Poll::Pending => return Poll::Pending,
                    }
                }
            }
        }
    }
}

impl AsyncWrite for VncStream {
    fn poll_write(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<std::io::Result<usize>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Err(std::io::Error::new(
                std::io::ErrorKind::BrokenPipe,
                "VNC stream is closed",
            ))),
            VncStreamProj::Tcp { inner } => inner.poll_write(cx, buf),
            VncStreamProj::Tls { inner } => inner.poll_write(cx, buf),
            VncStreamProj::Ra2 { mut inner, state } => {
                if !state.pending_packet.is_empty() {
                    match poll_flush_ra2_packet(inner.as_mut(), state, cx) {
                        Poll::Ready(Ok(())) => {}
                        Poll::Ready(Err(error)) => return Poll::Ready(Err(error)),
                        Poll::Pending => {
                            if state.pending_plaintext_reported {
                                return Poll::Pending;
                            }
                        }
                    }
                }

                if state.pending_packet.is_empty() {
                    if buf.is_empty() {
                        return Poll::Ready(Ok(0));
                    }
                    let plaintext_len = buf.len().min(RA2_MAX_MESSAGE_SIZE);
                    match encrypt_ra2_packet(
                        &state.write_key,
                        state.write_counter,
                        &buf[..plaintext_len],
                    ) {
                        Ok(packet) => {
                            state.pending_packet = packet;
                            state.pending_packet_offset = 0;
                            state.pending_plaintext_len = plaintext_len;
                            state.pending_plaintext_reported = true;
                            state.write_counter = state.write_counter.wrapping_add(1);
                            return Poll::Ready(Ok(plaintext_len));
                        }
                        Err(error) => {
                            return Poll::Ready(Err(std::io::Error::new(
                                std::io::ErrorKind::InvalidData,
                                error.to_string(),
                            )))
                        }
                    }
                }

                Poll::Pending
            }
        }
    }

    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Ok(())),
            VncStreamProj::Tcp { inner } => inner.poll_flush(cx),
            VncStreamProj::Tls { inner } => inner.poll_flush(cx),
            VncStreamProj::Ra2 { mut inner, state } => {
                match poll_flush_ra2_packet(inner.as_mut(), state, cx) {
                    Poll::Ready(Ok(())) => inner.poll_flush(cx),
                    Poll::Ready(Err(error)) => Poll::Ready(Err(error)),
                    Poll::Pending => Poll::Pending,
                }
            }
        }
    }

    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Ok(())),
            VncStreamProj::Tcp { inner } => inner.poll_shutdown(cx),
            VncStreamProj::Tls { inner } => inner.poll_shutdown(cx),
            VncStreamProj::Ra2 { mut inner, state } => {
                match poll_flush_ra2_packet(inner.as_mut(), state, cx) {
                    Poll::Ready(Ok(())) => inner.poll_shutdown(cx),
                    Poll::Ready(Err(error)) => Poll::Ready(Err(error)),
                    Poll::Pending => Poll::Pending,
                }
            }
        }
    }
}

impl VncStream {
    pub(super) fn upgrade_to_ra2_stream(
        self,
        read_key: Vec<u8>,
        write_key: Vec<u8>,
        read_counter: u16,
        write_counter: u16,
    ) -> Self {
        Self::Ra2 {
            inner: Box::new(self),
            state: Ra2StreamState::new(read_key, write_key, read_counter, write_counter),
        }
    }

    pub(super) async fn upgrade_to_tls(
        self,
        server_name: ServerName<'static>,
        trust_target: &VncTrustTarget,
        trust_store: &VncTrustStore,
        auth_certificate_path: Option<&str>,
    ) -> Result<Self> {
        let connector = build_tls_connector(trust_target, trust_store, auth_certificate_path)?;
        match self {
            Self::Closed => Err(AppError::Other("VNC stream is not connected".to_string())),
            Self::Tcp { inner } => connector
                .connect(server_name, inner)
                .await
                .map(|inner| Self::Tls { inner })
                .map_err(|error| {
                    AppError::Other(format!("Establish VNC TLS session failed: {error}"))
                }),
            Self::Tls { .. } => Err(AppError::Other(
                "VNC stream is already encrypted".to_string(),
            )),
            Self::Ra2 { .. } => Err(AppError::Other(
                "VNC stream is already wrapped by RSA-AES encryption".to_string(),
            )),
        }
    }

    pub(super) fn transport_label(&self) -> &'static str {
        match self {
            Self::Closed | Self::Tcp { .. } => "tcp",
            Self::Tls { .. } => "tls",
            Self::Ra2 { .. } => "rsa-aes",
        }
    }

    pub(super) fn tls_metadata(&self) -> Option<VncTlsConnectionMetadata> {
        let Self::Tls { inner } = self else {
            return None;
        };

        let (_, connection) = inner.get_ref();
        let peer_certificates = connection.peer_certificates();
        let peer_certificate_count = peer_certificates.map(|certs| certs.len()).unwrap_or(0);
        let peer_certificate_fingerprint_sha256 = peer_certificates
            .and_then(|certs| certs.first())
            .map(|certificate| sha256_fingerprint(certificate.as_ref()));

        Some(VncTlsConnectionMetadata {
            protocol_version: connection
                .protocol_version()
                .and_then(|version| version.as_str().map(str::to_string)),
            cipher_suite: connection
                .negotiated_cipher_suite()
                .and_then(|suite| suite.suite().as_str().map(str::to_string)),
            validation: Some("native-root-store".to_string()),
            peer_certificate_count: peer_certificate_count as u16,
            peer_certificate_fingerprint_sha256,
        })
    }
}

fn poll_fill_ra2_plaintext(
    mut inner: Pin<&mut Box<VncStream>>,
    state: &mut Ra2StreamState,
    cx: &mut Context<'_>,
) -> Poll<std::io::Result<()>> {
    if state.read_header_filled < state.read_header.len() {
        let mut read_buf = ReadBuf::new(&mut state.read_header[state.read_header_filled..]);
        match inner.as_mut().poll_read(cx, &mut read_buf) {
            Poll::Ready(Ok(())) => {
                let count = read_buf.filled().len();
                if count == 0 {
                    return Poll::Ready(Err(std::io::Error::new(
                        std::io::ErrorKind::UnexpectedEof,
                        "RA2 stream closed while reading packet header",
                    )));
                }
                state.read_header_filled += count;
                if state.read_header_filled < state.read_header.len() {
                    return Poll::Pending;
                }
                let plaintext_len = usize::from(u16::from_be_bytes(state.read_header));
                state.read_ciphertext = vec![0_u8; plaintext_len + 16];
                state.read_ciphertext_filled = 0;
            }
            Poll::Ready(Err(error)) => return Poll::Ready(Err(error)),
            Poll::Pending => return Poll::Pending,
        }
    }

    if state.read_ciphertext_filled < state.read_ciphertext.len() {
        let mut read_buf = ReadBuf::new(&mut state.read_ciphertext[state.read_ciphertext_filled..]);
        match inner.as_mut().poll_read(cx, &mut read_buf) {
            Poll::Ready(Ok(())) => {
                let count = read_buf.filled().len();
                if count == 0 {
                    return Poll::Ready(Err(std::io::Error::new(
                        std::io::ErrorKind::UnexpectedEof,
                        "RA2 stream closed while reading packet payload",
                    )));
                }
                state.read_ciphertext_filled += count;
                if state.read_ciphertext_filled < state.read_ciphertext.len() {
                    return Poll::Pending;
                }
            }
            Poll::Ready(Err(error)) => return Poll::Ready(Err(error)),
            Poll::Pending => return Poll::Pending,
        }
    }

    match decrypt_ra2_packet(&state.read_key, state.read_counter, &state.read_ciphertext) {
        Ok(plaintext) => {
            state.read_plaintext = plaintext;
            state.read_plaintext_offset = 0;
            state.read_header_filled = 0;
            state.read_ciphertext.clear();
            state.read_ciphertext_filled = 0;
            state.read_counter = state.read_counter.wrapping_add(1);
            Poll::Ready(Ok(()))
        }
        Err(error) => Poll::Ready(Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            error.to_string(),
        ))),
    }
}

fn poll_flush_ra2_packet(
    mut inner: Pin<&mut Box<VncStream>>,
    state: &mut Ra2StreamState,
    cx: &mut Context<'_>,
) -> Poll<std::io::Result<()>> {
    while state.pending_packet_offset < state.pending_packet.len() {
        match inner
            .as_mut()
            .poll_write(cx, &state.pending_packet[state.pending_packet_offset..])
        {
            Poll::Ready(Ok(0)) => {
                return Poll::Ready(Err(std::io::Error::new(
                    std::io::ErrorKind::WriteZero,
                    "RA2 stream wrote zero bytes",
                )))
            }
            Poll::Ready(Ok(count)) => {
                state.pending_packet_offset += count;
            }
            Poll::Ready(Err(error)) => return Poll::Ready(Err(error)),
            Poll::Pending => return Poll::Pending,
        }
    }

    state.pending_packet.clear();
    state.pending_packet_offset = 0;
    state.pending_plaintext_len = 0;
    state.pending_plaintext_reported = false;
    Poll::Ready(Ok(()))
}

fn encrypt_ra2_packet(key: &[u8], counter: u16, plaintext: &[u8]) -> Result<Vec<u8>> {
    let nonce = ra2_nonce(counter);
    let nonce = GenericArray::from_slice(&nonce);
    if key.len() == 32 {
        type Aes256Eax = Eax<Aes256>;
        let cipher = Aes256Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 AES-256 cipher failed: {error}"))
        })?;
        let mut ciphertext = plaintext.to_vec();
        let tag = cipher
            .encrypt_in_place_detached(nonce, b"", &mut ciphertext)
            .map_err(|error| AppError::Other(format!("Encrypt RA2 packet failed: {error}")))?;
        let mut packet = Vec::with_capacity(2 + ciphertext.len() + tag.len());
        packet.extend_from_slice(&(plaintext.len() as u16).to_be_bytes());
        packet.extend_from_slice(&ciphertext);
        packet.extend_from_slice(tag.as_slice());
        Ok(packet)
    } else {
        type Aes128Eax = Eax<Aes128>;
        let cipher = Aes128Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 AES-128 cipher failed: {error}"))
        })?;
        let mut ciphertext = plaintext.to_vec();
        let tag = cipher
            .encrypt_in_place_detached(nonce, b"", &mut ciphertext)
            .map_err(|error| AppError::Other(format!("Encrypt RA2 packet failed: {error}")))?;
        let mut packet = Vec::with_capacity(2 + ciphertext.len() + tag.len());
        packet.extend_from_slice(&(plaintext.len() as u16).to_be_bytes());
        packet.extend_from_slice(&ciphertext);
        packet.extend_from_slice(tag.as_slice());
        Ok(packet)
    }
}

fn decrypt_ra2_packet(key: &[u8], counter: u16, packet: &[u8]) -> Result<Vec<u8>> {
    if packet.len() < 16 {
        return Err(AppError::Other(
            "RA2 packet is shorter than the authentication tag".to_string(),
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
            AppError::Other(format!("Prepare RA2 AES-256 cipher failed: {error}"))
        })?;
        cipher
            .decrypt_in_place_detached(nonce, b"", &mut ciphertext, tag)
            .map_err(|_| {
                AppError::Other("RA2 packet authentication tag verification failed".to_string())
            })?;
    } else {
        type Aes128Eax = Eax<Aes128>;
        let cipher = Aes128Eax::new_from_slice(key).map_err(|error| {
            AppError::Other(format!("Prepare RA2 AES-128 cipher failed: {error}"))
        })?;
        cipher
            .decrypt_in_place_detached(nonce, b"", &mut ciphertext, tag)
            .map_err(|_| {
                AppError::Other("RA2 packet authentication tag verification failed".to_string())
            })?;
    }
    Ok(ciphertext)
}

fn ra2_nonce(counter: u16) -> [u8; 16] {
    let mut nonce = [0_u8; 16];
    nonce[0..2].copy_from_slice(&counter.to_le_bytes());
    nonce
}

#[cfg(test)]
mod tests {
    use super::{decrypt_ra2_packet, encrypt_ra2_packet, ra2_nonce};

    #[test]
    fn ra2_packet_roundtrip_preserves_plaintext() {
        let key = [0x11_u8; 16];
        let plaintext = b"hello-ra2";

        let packet = encrypt_ra2_packet(&key, 7, plaintext).expect("packet should encrypt");
        let decrypted = decrypt_ra2_packet(&key, 7, &packet[2..]).expect("packet should decrypt");

        assert_eq!(
            u16::from_be_bytes([packet[0], packet[1]]) as usize,
            plaintext.len()
        );
        assert_eq!(decrypted, plaintext);
    }

    #[test]
    fn ra256_packet_roundtrip_preserves_plaintext() {
        let key = [0x33_u8; 32];
        let plaintext = b"hello-ra256";

        let packet = encrypt_ra2_packet(&key, 11, plaintext).expect("packet should encrypt");
        let decrypted = decrypt_ra2_packet(&key, 11, &packet[2..]).expect("packet should decrypt");

        assert_eq!(
            u16::from_be_bytes([packet[0], packet[1]]) as usize,
            plaintext.len()
        );
        assert_eq!(decrypted, plaintext);
    }

    #[test]
    fn ra2_packet_rejects_tampered_ciphertext() {
        let key = [0x22_u8; 16];
        let plaintext = b"tamper-check";
        let mut packet = encrypt_ra2_packet(&key, 9, plaintext).expect("packet should encrypt");
        packet[5] ^= 0x7F;

        let error =
            decrypt_ra2_packet(&key, 9, &packet[2..]).expect_err("tampered packet must fail");
        assert!(error.to_string().contains("authentication tag"));
    }

    #[test]
    fn ra2_nonce_uses_little_endian_counter_prefix() {
        let nonce = ra2_nonce(0x3412);

        assert_eq!(nonce[0], 0x12);
        assert_eq!(nonce[1], 0x34);
        assert!(nonce[2..].iter().all(|byte| *byte == 0));
    }
}
