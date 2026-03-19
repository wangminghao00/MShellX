use super::{PixelFormat, VncStream};

#[derive(Debug)]
pub struct VncSessionInit {
    pub stream: VncStream,
    pub width: u16,
    pub height: u16,
    pub name: String,
    pub security_label: String,
    pub pixel_format: PixelFormat,
    pub server_pixel_format: PixelFormat,
    pub security: VncSecurityMetadata,
}

#[derive(Debug, Clone)]
pub struct VncSecurityMetadata {
    pub transport: String,
    pub security_label: String,
    pub tls_mode: String,
    pub tls_active: bool,
    pub tls_server_name: Option<String>,
    pub tls_protocol_version: Option<String>,
    pub tls_cipher_suite: Option<String>,
    pub tls_validation: Option<String>,
    pub peer_certificate_count: u16,
    pub peer_certificate_fingerprint_sha256: Option<String>,
}
