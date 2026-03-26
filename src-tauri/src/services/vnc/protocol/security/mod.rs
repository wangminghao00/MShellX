mod auth;
mod selection;
mod tight;
mod vencrypt;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{VncAuthMode, VncEncryptionPolicy};
use crate::services::vnc::VncTrustStore;

use super::{VncSessionRequest, VncStream};

#[derive(Debug, Clone, Default)]
pub(super) struct VncSecurityOutcome {
    pub(super) label: String,
    pub(super) tls_server_name: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub(super) struct VncTlsConnectionMetadata {
    pub(super) protocol_version: Option<String>,
    pub(super) cipher_suite: Option<String>,
    pub(super) validation: Option<String>,
    pub(super) peer_certificate_count: u16,
    pub(super) peer_certificate_fingerprint_sha256: Option<String>,
}

pub(super) fn select_security_type(
    security_types: &[u8],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
    has_username: bool,
    has_password: bool,
) -> Result<u8> {
    selection::select_security_type(
        security_types,
        auth_mode,
        encryption_policy,
        has_username,
        has_password,
    )
}

pub(super) async fn perform_vnc_auth_33(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    security_type: u32,
    trust_store: &VncTrustStore,
) -> Result<VncSecurityOutcome> {
    ensure_vnc_auth_supported(request.auth_mode)?;
    match security_type {
        1 => {
            if requires_encryption(request.encryption_policy) {
                Err(AppError::Other(
                    "VNC encryption is required, but RFB 3.3 server selected insecure auth"
                        .to_string(),
                ))
            } else if !matches!(request.auth_mode, VncAuthMode::Auto | VncAuthMode::None) {
                Err(AppError::Other(
                    "VNC server selected no-authentication, but current auth mode does not allow it"
                        .to_string(),
                ))
            } else {
                Ok(VncSecurityOutcome {
                    label: "None".to_string(),
                    ..VncSecurityOutcome::default()
                })
            }
        }
        2 => {
            if requires_encryption(request.encryption_policy) {
                Err(AppError::Other(
                    "VNC encryption is required, but RFB 3.3 server selected legacy VNC authentication"
                        .to_string(),
                ))
            } else if !matches!(
                request.auth_mode,
                VncAuthMode::Auto | VncAuthMode::VncPassword
            ) {
                Err(AppError::Other(
                    "VNC server selected password authentication, but current auth mode does not allow it"
                        .to_string(),
                ))
            } else {
                auth::perform_vnc_auth_challenge(stream, request.connection.password.as_deref())
                    .await
                    .map(|label| VncSecurityOutcome {
                        label,
                        ..VncSecurityOutcome::default()
                    })
            }
        }
        16 => {
            if requires_encryption(request.encryption_policy) {
                Err(AppError::Other(
                    "VNC encryption is required, but RFB 3.3 Tight security does not guarantee TLS"
                        .to_string(),
                ))
            } else {
                tight::perform_tight_security(
                    stream,
                    request.auth_mode,
                    request.connection.password.as_deref(),
                )
                .await
            }
        }
        5 => auth::perform_ra2_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        6 => auth::perform_ra2ne_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        129 => auth::perform_ra256_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        130 => auth::perform_rane256_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        19 => vencrypt::perform_vencrypt_security(stream, request, trust_store).await,
        30 => auth::perform_apple_ard_auth(
            stream,
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )
        .await
        .map(|label| VncSecurityOutcome {
            label,
            ..VncSecurityOutcome::default()
        }),
        113 => auth::perform_mslogonii_auth(
            stream,
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )
        .await
        .map(|label| VncSecurityOutcome {
            label,
            ..VncSecurityOutcome::default()
        }),
        other => Err(AppError::Other(format!(
            "Unsupported VNC 3.3 security type: {other}"
        ))),
    }
}

pub(super) async fn perform_vnc_security(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    security_type: u8,
    trust_store: &VncTrustStore,
) -> Result<VncSecurityOutcome> {
    match security_type {
        super::VNC_SECURITY_NONE => auth::read_security_result(stream, "None").await,
        super::VNC_SECURITY_VNC_AUTH => {
            auth::perform_vnc_auth_challenge(stream, request.connection.password.as_deref())
                .await
                .map(|label| VncSecurityOutcome {
                    label,
                    ..VncSecurityOutcome::default()
                })
        }
        super::VNC_SECURITY_TIGHT => {
            tight::perform_tight_security(
                stream,
                request.auth_mode,
                request.connection.password.as_deref(),
            )
            .await
        }
        super::VNC_SECURITY_VENCRYPT => {
            vencrypt::perform_vencrypt_security(stream, request, trust_store).await
        }
        super::VNC_SECURITY_RA2 => auth::perform_ra2_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        super::VNC_SECURITY_RA2NE => auth::perform_ra2ne_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        super::VNC_SECURITY_RA256 => auth::perform_ra256_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        super::VNC_SECURITY_RANE256 => auth::perform_rane256_auth(stream, request, trust_store)
            .await
            .map(|label| VncSecurityOutcome {
                label,
                ..VncSecurityOutcome::default()
            }),
        super::VNC_SECURITY_ARD => auth::perform_apple_ard_auth(
            stream,
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )
        .await
        .map(|label| VncSecurityOutcome {
            label,
            ..VncSecurityOutcome::default()
        }),
        super::VNC_SECURITY_MSLOGON_II => auth::perform_mslogonii_auth(
            stream,
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )
        .await
        .map(|label| VncSecurityOutcome {
            label,
            ..VncSecurityOutcome::default()
        }),
        other => Err(AppError::Other(format!(
            "Unsupported VNC security type: {other}"
        ))),
    }
}

#[cfg(test)]
pub(super) fn encode_plain_auth_credentials(
    username: Option<&str>,
    password: Option<&str>,
) -> Result<Vec<u8>> {
    auth::encode_plain_auth_credentials(username, password)
}

#[cfg(test)]
pub(super) fn select_vencrypt_subtype(
    subtypes: &[u32],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
    has_username: bool,
    has_password: bool,
) -> Result<u32> {
    selection::select_vencrypt_subtype(
        subtypes,
        auth_mode,
        encryption_policy,
        has_username,
        has_password,
    )
}

fn requires_encryption(policy: VncEncryptionPolicy) -> bool {
    matches!(
        policy,
        VncEncryptionPolicy::RequireEncrypted | VncEncryptionPolicy::RequireX509
    )
}

fn ensure_vnc_auth_supported(auth_mode: VncAuthMode) -> Result<()> {
    let _ = auth_mode;
    Ok(())
}
