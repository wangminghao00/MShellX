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
        }
    }

    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Ok(())),
            VncStreamProj::Tcp { inner } => inner.poll_flush(cx),
            VncStreamProj::Tls { inner } => inner.poll_flush(cx),
        }
    }

    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        match self.project() {
            VncStreamProj::Closed => Poll::Ready(Ok(())),
            VncStreamProj::Tcp { inner } => inner.poll_shutdown(cx),
            VncStreamProj::Tls { inner } => inner.poll_shutdown(cx),
        }
    }
}

impl VncStream {
    pub(super) async fn upgrade_to_tls(
        self,
        server_name: ServerName<'static>,
        trust_target: &VncTrustTarget,
        trust_store: &VncTrustStore,
    ) -> Result<Self> {
        let connector = build_tls_connector(trust_target, trust_store)?;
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
        }
    }

    pub(super) fn transport_label(&self) -> &'static str {
        match self {
            Self::Closed | Self::Tcp { .. } => "tcp",
            Self::Tls { .. } => "tls",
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
