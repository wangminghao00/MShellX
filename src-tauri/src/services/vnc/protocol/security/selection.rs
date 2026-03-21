use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{VncAuthMode, VncEncryptionPolicy};

use super::super::{
    VENCRYPT_AUTH_PLAIN, VENCRYPT_AUTH_TLS_NONE, VENCRYPT_AUTH_TLS_PLAIN, VENCRYPT_AUTH_TLS_VNC,
    VENCRYPT_AUTH_X509_NONE, VENCRYPT_AUTH_X509_PLAIN, VENCRYPT_AUTH_X509_VNC, VNC_SECURITY_NONE,
    VNC_SECURITY_TIGHT, VNC_SECURITY_VENCRYPT, VNC_SECURITY_VNC_AUTH,
};

pub(super) fn select_security_type(
    security_types: &[u8],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
    has_username: bool,
    has_password: bool,
) -> Result<u8> {
    ensure_supported_auth_mode(auth_mode)?;
    let has_vencrypt = security_types.contains(&VNC_SECURITY_VENCRYPT);

    match encryption_policy {
        VncEncryptionPolicy::AlwaysMaximum | VncEncryptionPolicy::AlwaysOn => {
            if has_vencrypt {
                Ok(VNC_SECURITY_VENCRYPT)
            } else {
                Err(AppError::Other(format!(
                    "VNC encryption policy {} requires VeNCrypt, but server only offers {:?}",
                    encryption_policy.label(),
                    security_types
                )))
            }
        }
        VncEncryptionPolicy::PreferOn | VncEncryptionPolicy::ServerChoice => {
            if has_vencrypt {
                Ok(VNC_SECURITY_VENCRYPT)
            } else {
                select_legacy_security_type(security_types, auth_mode, has_username, has_password)
                    .ok_or_else(|| {
                        unsupported_security_type_error(
                            security_types,
                            auth_mode,
                            encryption_policy,
                        )
                    })
            }
        }
        VncEncryptionPolicy::PreferOff => {
            if prefers_unencrypted_plain(auth_mode, has_username) && has_vencrypt {
                Ok(VNC_SECURITY_VENCRYPT)
            } else if let Some(selected) =
                select_legacy_security_type(security_types, auth_mode, has_username, has_password)
            {
                Ok(selected)
            } else if has_vencrypt {
                Ok(VNC_SECURITY_VENCRYPT)
            } else {
                Err(unsupported_security_type_error(
                    security_types,
                    auth_mode,
                    encryption_policy,
                ))
            }
        }
    }
}

pub(super) fn select_vencrypt_subtype(
    subtypes: &[u32],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
    has_username: bool,
    has_password: bool,
) -> Result<u32> {
    ensure_supported_auth_mode(auth_mode)?;

    let plain_allowed = allows_plain(auth_mode, has_username);
    let vnc_allowed = allows_vnc_password(auth_mode, has_password);
    let none_allowed = allows_none(auth_mode);

    let mut candidates = Vec::new();
    match encryption_policy {
        VncEncryptionPolicy::AlwaysMaximum => {
            push_x509_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
        VncEncryptionPolicy::AlwaysOn => {
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
        VncEncryptionPolicy::PreferOn | VncEncryptionPolicy::ServerChoice => {
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
            if plain_allowed {
                candidates.push(VENCRYPT_AUTH_PLAIN);
            }
        }
        VncEncryptionPolicy::PreferOff => {
            if plain_allowed {
                candidates.push(VENCRYPT_AUTH_PLAIN);
            }
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
    }

    candidates
        .into_iter()
        .find(|subtype| subtypes.contains(subtype))
        .ok_or_else(|| {
            AppError::Other(format!(
                "No compatible VeNCrypt subtype for auth mode {} and encryption policy {} in {:?}",
                auth_mode.label(),
                encryption_policy.label(),
                subtypes
                    .iter()
                    .map(|subtype| vencrypt_subtype_name(*subtype))
                    .collect::<Vec<_>>()
            ))
        })
}

fn push_x509_candidates(
    output: &mut Vec<u32>,
    plain_allowed: bool,
    vnc_allowed: bool,
    none_allowed: bool,
) {
    if plain_allowed {
        output.push(VENCRYPT_AUTH_X509_PLAIN);
    }
    if vnc_allowed {
        output.push(VENCRYPT_AUTH_X509_VNC);
    }
    if none_allowed {
        output.push(VENCRYPT_AUTH_X509_NONE);
    }
}

fn push_encrypted_candidates(
    output: &mut Vec<u32>,
    plain_allowed: bool,
    vnc_allowed: bool,
    none_allowed: bool,
) {
    push_x509_candidates(output, plain_allowed, vnc_allowed, none_allowed);
    if plain_allowed {
        output.push(VENCRYPT_AUTH_TLS_PLAIN);
    }
    if vnc_allowed {
        output.push(VENCRYPT_AUTH_TLS_VNC);
    }
    if none_allowed {
        output.push(VENCRYPT_AUTH_TLS_NONE);
    }
}

fn select_legacy_security_type(
    security_types: &[u8],
    auth_mode: VncAuthMode,
    has_username: bool,
    has_password: bool,
) -> Option<u8> {
    let vnc_allowed = allows_vnc_password(auth_mode, has_password);
    let none_allowed = allows_none(auth_mode);
    let tight_allowed = match auth_mode {
        VncAuthMode::UserPass => false,
        VncAuthMode::Sso | VncAuthMode::Smartcard => false,
        VncAuthMode::VncPassword => true,
        VncAuthMode::None => true,
        VncAuthMode::Auto => vnc_allowed || none_allowed || has_username,
    };

    if security_types.contains(&VNC_SECURITY_TIGHT) && tight_allowed {
        Some(VNC_SECURITY_TIGHT)
    } else if security_types.contains(&VNC_SECURITY_VNC_AUTH) && vnc_allowed {
        Some(VNC_SECURITY_VNC_AUTH)
    } else if security_types.contains(&VNC_SECURITY_NONE) && none_allowed {
        Some(VNC_SECURITY_NONE)
    } else {
        None
    }
}

fn allows_plain(auth_mode: VncAuthMode, has_username: bool) -> bool {
    match auth_mode {
        VncAuthMode::Auto => has_username,
        VncAuthMode::UserPass => true,
        _ => false,
    }
}

fn allows_vnc_password(auth_mode: VncAuthMode, has_password: bool) -> bool {
    match auth_mode {
        VncAuthMode::Auto => has_password,
        VncAuthMode::VncPassword => true,
        _ => false,
    }
}

fn allows_none(auth_mode: VncAuthMode) -> bool {
    matches!(auth_mode, VncAuthMode::Auto | VncAuthMode::None)
}

fn prefers_unencrypted_plain(auth_mode: VncAuthMode, has_username: bool) -> bool {
    matches!(auth_mode, VncAuthMode::UserPass)
        || matches!(auth_mode, VncAuthMode::Auto) && has_username
}

fn ensure_supported_auth_mode(auth_mode: VncAuthMode) -> Result<()> {
    match auth_mode {
        VncAuthMode::Sso => Err(AppError::Other(
            "VNC single sign-on authentication is not implemented yet".to_string(),
        )),
        VncAuthMode::Smartcard => Err(AppError::Other(
            "VNC smartcard / certificate store authentication is not implemented yet".to_string(),
        )),
        _ => Ok(()),
    }
}

fn unsupported_security_type_error(
    security_types: &[u8],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
) -> AppError {
    AppError::Other(format!(
        "No compatible VNC security type for auth mode {} and encryption policy {} in {:?}",
        auth_mode.label(),
        encryption_policy.label(),
        security_types
            .iter()
            .map(|security_type| security_type_name(*security_type))
            .collect::<Vec<_>>()
    ))
}

pub(super) fn vencrypt_subtype_name(subtype: u32) -> &'static str {
    match subtype {
        VENCRYPT_AUTH_PLAIN => "Plain",
        VENCRYPT_AUTH_TLS_NONE => "TLSNone",
        VENCRYPT_AUTH_TLS_VNC => "TLSVnc",
        VENCRYPT_AUTH_TLS_PLAIN => "TLSPlain",
        VENCRYPT_AUTH_X509_NONE => "X509None",
        VENCRYPT_AUTH_X509_VNC => "X509Vnc",
        VENCRYPT_AUTH_X509_PLAIN => "X509Plain",
        _ => "Unknown",
    }
}

fn security_type_name(security_type: u8) -> &'static str {
    match security_type {
        VNC_SECURITY_NONE => "None",
        VNC_SECURITY_VNC_AUTH => "VNCAuth",
        VNC_SECURITY_TIGHT => "Tight",
        VNC_SECURITY_VENCRYPT => "VeNCrypt",
        _ => "Unknown",
    }
}
