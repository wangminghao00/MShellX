use std::net::TcpStream;
use std::sync::{mpsc, Arc};
use std::time::Duration;

use ironrdp::cliprdr::backend::CliprdrBackend;
use ironrdp::cliprdr::pdu::{
    ClipboardFormat, ClipboardGeneralCapabilityFlags, FileContentsRequest, FileContentsResponse,
    FormatDataRequest, FormatDataResponse, LockDataId,
};
use ironrdp::connector::{self, Credentials};
use ironrdp::graphics::image_processing::PixelFormat;
use ironrdp::pdu::gcc::KeyboardType;
use ironrdp::pdu::rdp::capability_sets::MajorPlatformType;
use ironrdp::session::ActiveStage;
use ironrdp_blocking::{connect_begin, connect_finalize, mark_as_upgraded, Framed};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types;
use rustls::{
    ClientConfig, ClientConnection, DigitallySignedStruct, RootCertStore, SignatureScheme,
    StreamOwned,
};
use sha2::{Digest, Sha256};
use sspi::network_client::reqwest_network_client::ReqwestNetworkClient;
use x509_cert::der::Decode as _;

use crate::host::supports_rdp_cred_ssp;
use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopSecurityMetadata};
use crate::services::proxy::connect_tcp_async;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum CliprdrBackendEvent {
    RequestFormatList,
    RequestFormatData(ironrdp::cliprdr::pdu::ClipboardFormatId),
    RemoteFormats(Vec<ironrdp::cliprdr::pdu::ClipboardFormatId>),
    RemoteText(String),
}

#[derive(Debug, Clone)]
pub(super) struct RdpRuntimeConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub domain: Option<String>,
    pub color_depth: u32,
    pub audio_mode: String,
    pub proxy: Option<DesktopProxyOptions>,
    pub strict_remote_identity: bool,
    pub tls_server_name: Option<String>,
    pub tls_validation: String,
    pub connect_timeout_ms: u32,
    pub width: u16,
    pub height: u16,
}

pub(super) struct RdpConnectedSession {
    pub(super) framed: Framed<StreamOwned<ClientConnection, TcpStream>>,
    pub(super) active_stage: ActiveStage,
    pub(super) image: ironrdp::session::image::DecodedImage,
    pub(super) cliprdr_events: mpsc::Receiver<CliprdrBackendEvent>,
    pub(super) last_buttons: u8,
    pub(super) last_surface: Option<(u16, u16)>,
    pub(super) last_frame_rgba: Vec<u8>,
    pub(super) security: DesktopSecurityMetadata,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RdpAudioMode {
    Redirect,
    RemotePlayback,
    Mute,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct RdpConnectorAudioPreferences {
    enable_audio_playback: bool,
    remote_console_audio: bool,
}

pub(super) fn connect_rdp_session(
    runtime_handle: &tokio::runtime::Handle,
    config: &RdpRuntimeConfig,
    local_clipboard: Option<String>,
) -> std::result::Result<RdpConnectedSession, String> {
    let stream = connect_rdp_transport(runtime_handle, config)?;
    stream
        .set_nodelay(true)
        .map_err(|error| format!("Failed to set TCP_NODELAY: {error}"))?;
    stream
        .set_read_timeout(Some(Duration::from_millis(50)))
        .map_err(|error| format!("Failed to set read timeout: {error}"))?;
    let client_addr = stream
        .local_addr()
        .map_err(|error| format!("Failed to inspect local socket address: {error}"))?;

    let (backend_tx, backend_rx) = mpsc::channel::<CliprdrBackendEvent>();
    let cliprdr = ironrdp::cliprdr::Cliprdr::new(Box::new(WorkerCliprdrBackend::new(
        backend_tx,
        local_clipboard.is_some(),
    )));
    let connector_config = build_connector_config(config)?;
    let mut connector = connector::ClientConnector::new(connector_config, client_addr);
    connector.attach_static_channel(cliprdr);
    let mut framed = Framed::new(stream);
    let should_upgrade = connect_begin(&mut framed, &mut connector)
        .map_err(|error| format_error_chain("RDP connection initiation failed", &error))?;
    let tcp_stream = framed.into_inner_no_leftover();
    let (tls_stream, server_public_key, security) = tls_upgrade(tcp_stream, config)?;

    let upgraded = mark_as_upgraded(should_upgrade, &mut connector);
    let mut framed = Framed::new(tls_stream);
    let mut network_client = ReqwestNetworkClient;
    let connection_result = connect_finalize(
        upgraded,
        &mut framed,
        connector,
        config.host.clone().into(),
        server_public_key,
        &mut network_client,
        None,
    )
    .map_err(|error| format_error_chain("RDP enhanced security handshake failed", &error))?;
    let image = ironrdp::session::image::DecodedImage::new(
        PixelFormat::RgbA32,
        connection_result.desktop_size.width,
        connection_result.desktop_size.height,
    );
    let active_stage = ActiveStage::new(connection_result);
    Ok(RdpConnectedSession {
        framed,
        active_stage,
        image,
        cliprdr_events: backend_rx,
        last_buttons: 0,
        last_surface: None,
        last_frame_rgba: vec![],
        security,
    })
}

fn build_connector_config(
    config: &RdpRuntimeConfig,
) -> std::result::Result<connector::Config, String> {
    let audio_preferences = resolve_connector_audio_preferences(&config.audio_mode)?;
    let client_dir = if cfg!(target_os = "windows") {
        "C:\\Windows\\System32\\mstscax.dll"
    } else if cfg!(target_os = "macos") {
        "/Applications"
    } else if cfg!(target_os = "linux") {
        "/usr/bin"
    } else {
        "/"
    };
    Ok(connector::Config {
        credentials: Credentials::UsernamePassword {
            username: config.username.clone(),
            password: config.password.clone(),
        },
        domain: config.domain.clone(),
        enable_tls: false,
        enable_credssp: supports_rdp_cred_ssp(),
        keyboard_type: KeyboardType::IbmEnhanced,
        keyboard_subtype: 0,
        keyboard_layout: 0,
        keyboard_functional_keys_count: 12,
        ime_file_name: String::new(),
        dig_product_id: String::new(),
        desktop_size: connector::DesktopSize {
            width: config.width.max(1),
            height: config.height.max(1),
        },
        bitmap: Some(connector::BitmapConfig {
            lossy_compression: false,
            color_depth: config.color_depth.clamp(16, 32),
            codecs: Default::default(),
        }),
        client_build: 0,
        client_name: "mshellx-inprocess".to_string(),
        client_dir: client_dir.to_string(),
        #[cfg(windows)]
        platform: MajorPlatformType::WINDOWS,
        #[cfg(target_os = "macos")]
        platform: MajorPlatformType::MACINTOSH,
        #[cfg(target_os = "ios")]
        platform: MajorPlatformType::IOS,
        #[cfg(target_os = "linux")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "android")]
        platform: MajorPlatformType::ANDROID,
        #[cfg(target_os = "freebsd")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "dragonfly")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "openbsd")]
        platform: MajorPlatformType::UNIX,
        #[cfg(target_os = "netbsd")]
        platform: MajorPlatformType::UNIX,
        enable_server_pointer: true,
        request_data: None,
        autologon: false,
        enable_audio_playback: audio_preferences.enable_audio_playback,
        remote_console_audio: audio_preferences.remote_console_audio,
        pointer_software_rendering: true,
        performance_flags: Default::default(),
        desktop_scale_factor: 0,
        hardware_id: None,
        license_cache: None,
        timezone_info: Default::default(),
    })
}

fn resolve_connector_audio_preferences(
    audio_mode: &str,
) -> std::result::Result<RdpConnectorAudioPreferences, String> {
    let mode = parse_audio_mode(audio_mode)?;
    Ok(RdpConnectorAudioPreferences {
        enable_audio_playback: mode != RdpAudioMode::Mute,
        remote_console_audio: mode == RdpAudioMode::RemotePlayback,
    })
}

fn parse_audio_mode(audio_mode: &str) -> std::result::Result<RdpAudioMode, String> {
    match audio_mode {
        "redirect" => Ok(RdpAudioMode::Redirect),
        "local" => Ok(RdpAudioMode::RemotePlayback),
        "mute" => Ok(RdpAudioMode::Mute),
        other => Err(format!("RDP audio mode `{other}` is invalid")),
    }
}

fn connect_rdp_transport(
    runtime_handle: &tokio::runtime::Handle,
    config: &RdpRuntimeConfig,
) -> std::result::Result<TcpStream, String> {
    let tokio_stream = runtime_handle
        .block_on(connect_tcp_async(
            &config.host,
            config.port,
            config.proxy.as_ref(),
            Duration::from_millis(u64::from(config.connect_timeout_ms.max(1000))),
        ))
        .map_err(|error| error.to_string())?;
    tokio_stream
        .into_std()
        .map_err(|error| format!("Convert RDP transport to std stream failed: {error}"))
}

fn tls_upgrade(
    stream: TcpStream,
    runtime: &RdpRuntimeConfig,
) -> std::result::Result<
    (
        StreamOwned<ClientConnection, TcpStream>,
        Vec<u8>,
        DesktopSecurityMetadata,
    ),
    String,
> {
    let tls_server_name = runtime
        .tls_server_name
        .clone()
        .unwrap_or_else(|| runtime.host.clone());
    let client_config = Arc::new(build_tls_client_config(runtime.strict_remote_identity)?);
    let server_name = tls_server_name
        .to_string()
        .try_into()
        .map_err(|error| format!("Invalid server name for TLS: {error}"))?;
    let client = ClientConnection::new(client_config, server_name)
        .map_err(|error| format!("Create TLS client failed: {error}"))?;
    let mut tls_stream = StreamOwned::new(client, stream);
    while tls_stream.conn.is_handshaking() {
        tls_stream
            .conn
            .complete_io(&mut tls_stream.sock)
            .map_err(|error| format!("Complete TLS handshake failed: {error}"))?;
    }
    let cert = tls_stream
        .conn
        .peer_certificates()
        .and_then(|certs| certs.first())
        .ok_or_else(|| "Peer certificate is missing".to_string())?;
    let parsed = x509_cert::Certificate::from_der(cert.as_ref())
        .map_err(|error| format!("Decode peer certificate failed: {error}"))?;
    let server_public_key = parsed
        .tbs_certificate
        .subject_public_key_info
        .subject_public_key
        .as_bytes()
        .ok_or_else(|| "Peer certificate public key is not byte-aligned".to_string())?
        .to_vec();
    let peer_certificates = tls_stream.conn.peer_certificates();
    let peer_certificate_count = peer_certificates.map(|certs| certs.len()).unwrap_or(0) as u16;
    let peer_certificate_fingerprint_sha256 = peer_certificates
        .and_then(|certs| certs.first())
        .map(|certificate| {
            let digest = Sha256::digest(certificate.as_ref());
            digest
                .iter()
                .map(|byte| format!("{byte:02X}"))
                .collect::<Vec<_>>()
                .join(":")
        });
    let security = DesktopSecurityMetadata {
        transport: "tls".to_string(),
        security_label: if runtime.strict_remote_identity {
            "CredSSP / TLS (validated)".to_string()
        } else {
            "CredSSP / TLS (unvalidated)".to_string()
        },
        tls_mode: Some(runtime.tls_validation.clone()),
        tls_active: true,
        tls_server_name: Some(tls_server_name),
        tls_protocol_version: tls_stream
            .conn
            .protocol_version()
            .and_then(|version| version.as_str().map(str::to_string)),
        tls_cipher_suite: tls_stream
            .conn
            .negotiated_cipher_suite()
            .and_then(|suite| suite.suite().as_str().map(str::to_string)),
        tls_validation: Some(if runtime.strict_remote_identity {
            "native-root-store".to_string()
        } else {
            "insecure-no-remote-identity".to_string()
        }),
        peer_certificate_count,
        peer_certificate_fingerprint_sha256,
    };
    Ok((tls_stream, server_public_key, security))
}

fn format_error_chain(context: &str, error: &(dyn std::error::Error + 'static)) -> String {
    let mut segments = vec![format!("{context}: {error}")];
    let mut current = error.source();
    while let Some(source) = current {
        let rendered = source.to_string();
        if !rendered.is_empty() && segments.last().map_or(true, |last| last != &rendered) {
            segments.push(rendered);
        }
        current = source.source();
    }
    segments.join(": ")
}

fn build_tls_client_config(
    strict_remote_identity: bool,
) -> std::result::Result<ClientConfig, String> {
    let mut config = if strict_remote_identity {
        let mut roots = RootCertStore::empty();
        let certificate_result = rustls_native_certs::load_native_certs();
        for certificate in certificate_result.certs {
            roots
                .add(certificate)
                .map_err(|error| format!("Load native TLS certificate failed: {error}"))?;
        }
        ClientConfig::builder()
            .with_root_certificates(roots)
            .with_no_client_auth()
    } else {
        ClientConfig::builder()
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(NoCertificateVerification))
            .with_no_client_auth()
    };
    config.resumption = rustls::client::Resumption::disabled();
    Ok(config)
}

#[derive(Debug)]
struct WorkerCliprdrBackend {
    temporary_directory: String,
    event_tx: mpsc::Sender<CliprdrBackendEvent>,
    has_local_formats: bool,
}

ironrdp::core::impl_as_any!(WorkerCliprdrBackend);

impl WorkerCliprdrBackend {
    fn new(event_tx: mpsc::Sender<CliprdrBackendEvent>, has_local_formats: bool) -> Self {
        Self {
            temporary_directory: std::env::temp_dir().to_string_lossy().to_string(),
            event_tx,
            has_local_formats,
        }
    }
}

impl CliprdrBackend for WorkerCliprdrBackend {
    fn temporary_directory(&self) -> &str {
        &self.temporary_directory
    }

    fn client_capabilities(&self) -> ClipboardGeneralCapabilityFlags {
        ClipboardGeneralCapabilityFlags::empty()
    }

    fn on_ready(&mut self) {}

    fn on_request_format_list(&mut self) {
        if self.has_local_formats {
            self.has_local_formats = false;
            let _ = self.event_tx.send(CliprdrBackendEvent::RequestFormatList);
        }
    }

    fn on_process_negotiated_capabilities(&mut self, _: ClipboardGeneralCapabilityFlags) {}

    fn on_remote_copy(&mut self, available_formats: &[ClipboardFormat]) {
        let formats = available_formats.iter().map(|format| format.id).collect();
        let _ = self
            .event_tx
            .send(CliprdrBackendEvent::RemoteFormats(formats));
    }

    fn on_format_data_request(&mut self, request: FormatDataRequest) {
        let _ = self
            .event_tx
            .send(CliprdrBackendEvent::RequestFormatData(request.format));
    }

    fn on_format_data_response(&mut self, response: FormatDataResponse<'_>) {
        if response.is_error() {
            return;
        }
        if let Ok(text) = response.to_unicode_string() {
            let _ = self.event_tx.send(CliprdrBackendEvent::RemoteText(text));
            return;
        }
        if let Ok(text) = response.to_string() {
            let _ = self.event_tx.send(CliprdrBackendEvent::RemoteText(text));
        }
    }

    fn on_file_contents_request(&mut self, _: FileContentsRequest) {}

    fn on_file_contents_response(&mut self, _: FileContentsResponse<'_>) {}

    fn on_lock(&mut self, _: LockDataId) {}

    fn on_unlock(&mut self, _: LockDataId) {}
}

#[derive(Debug)]
struct NoCertificateVerification;

impl ServerCertVerifier for NoCertificateVerification {
    fn verify_server_cert(
        &self,
        _: &pki_types::CertificateDer<'_>,
        _: &[pki_types::CertificateDer<'_>],
        _: &pki_types::ServerName<'_>,
        _: &[u8],
        _: pki_types::UnixTime,
    ) -> std::result::Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        _: &[u8],
        _: &pki_types::CertificateDer<'_>,
        _: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn verify_tls13_signature(
        &self,
        _: &[u8],
        _: &pki_types::CertificateDer<'_>,
        _: &DigitallySignedStruct,
    ) -> std::result::Result<HandshakeSignatureValid, rustls::Error> {
        Ok(HandshakeSignatureValid::assertion())
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        vec![
            SignatureScheme::RSA_PKCS1_SHA1,
            SignatureScheme::ECDSA_SHA1_Legacy,
            SignatureScheme::RSA_PKCS1_SHA256,
            SignatureScheme::ECDSA_NISTP256_SHA256,
            SignatureScheme::RSA_PKCS1_SHA384,
            SignatureScheme::ECDSA_NISTP384_SHA384,
            SignatureScheme::RSA_PKCS1_SHA512,
            SignatureScheme::ECDSA_NISTP521_SHA512,
            SignatureScheme::RSA_PSS_SHA256,
            SignatureScheme::RSA_PSS_SHA384,
            SignatureScheme::RSA_PSS_SHA512,
            SignatureScheme::ED25519,
            SignatureScheme::ED448,
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::{
        build_connector_config, parse_audio_mode, resolve_connector_audio_preferences,
        RdpAudioMode, RdpRuntimeConfig,
    };

    fn sample_runtime_config(audio_mode: &str) -> RdpRuntimeConfig {
        RdpRuntimeConfig {
            host: "rdp.example.test".to_string(),
            port: 3389,
            username: "Administrator".to_string(),
            password: "secret".to_string(),
            domain: Some("LAB".to_string()),
            color_depth: 32,
            audio_mode: audio_mode.to_string(),
            proxy: None,
            strict_remote_identity: true,
            tls_server_name: Some("rdp.example.test".to_string()),
            tls_validation: "systemOrTrustStore".to_string(),
            connect_timeout_ms: 8000,
            width: 1600,
            height: 900,
        }
    }

    #[test]
    fn parse_audio_mode_supports_all_rdp_audio_variants() {
        assert_eq!(parse_audio_mode("redirect").unwrap(), RdpAudioMode::Redirect);
        assert_eq!(
            parse_audio_mode("local").unwrap(),
            RdpAudioMode::RemotePlayback
        );
        assert_eq!(parse_audio_mode("mute").unwrap(), RdpAudioMode::Mute);
    }

    #[test]
    fn connector_audio_preferences_redirect_audio_by_default() {
        let preferences = resolve_connector_audio_preferences("redirect").unwrap();

        assert!(preferences.enable_audio_playback);
        assert!(!preferences.remote_console_audio);
    }

    #[test]
    fn connector_audio_preferences_leave_audio_on_remote_host() {
        let preferences = resolve_connector_audio_preferences("local").unwrap();

        assert!(preferences.enable_audio_playback);
        assert!(preferences.remote_console_audio);
    }

    #[test]
    fn connector_audio_preferences_disable_audio_when_muted() {
        let preferences = resolve_connector_audio_preferences("mute").unwrap();

        assert!(!preferences.enable_audio_playback);
        assert!(!preferences.remote_console_audio);
    }

    #[test]
    fn connector_config_sets_remote_console_audio_for_local_playback() {
        let config = build_connector_config(&sample_runtime_config("local"));

        let config = config.unwrap();

        assert!(config.enable_audio_playback);
        assert!(config.remote_console_audio);
    }
}
