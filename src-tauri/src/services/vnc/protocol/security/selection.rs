use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{VncAuthMode, VncEncryptionPolicy};

use super::super::{
    VENCRYPT_AUTH_PLAIN, VENCRYPT_AUTH_TLS_NONE, VENCRYPT_AUTH_TLS_PLAIN, VENCRYPT_AUTH_TLS_VNC,
    VENCRYPT_AUTH_X509_NONE, VENCRYPT_AUTH_X509_PLAIN, VENCRYPT_AUTH_X509_VNC, VNC_SECURITY_ARD,
    VNC_SECURITY_MSLOGON_II, VNC_SECURITY_NONE, VNC_SECURITY_RA2, VNC_SECURITY_RA256,
    VNC_SECURITY_RA2NE, VNC_SECURITY_RANE256, VNC_SECURITY_TIGHT, VNC_SECURITY_VENCRYPT,
    VNC_SECURITY_VNC_AUTH,
};

pub(super) fn select_security_type(
    security_types: &[u8],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
    has_username: bool,
    has_password: bool,
) -> Result<u8> {
    ensure_supported_auth_mode(auth_mode)?;
    if let Some(selected) = select_proprietary_security_type(security_types, auth_mode) {
        return Ok(selected);
    }
    if is_proprietary_auth_mode(auth_mode) {
        return Err(unsupported_security_type_error(
            security_types,
            auth_mode,
            encryption_policy,
        ));
    }
    let has_vencrypt = security_types.contains(&VNC_SECURITY_VENCRYPT);

    match encryption_policy {
        VncEncryptionPolicy::RequireX509 | VncEncryptionPolicy::RequireEncrypted => {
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
        VncEncryptionPolicy::PreferEncrypted => {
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
        VncEncryptionPolicy::ServerChoice => {
            if let Some(selected) =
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
        VncEncryptionPolicy::PreferUnencrypted => {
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
        VncEncryptionPolicy::RequireX509 => {
            push_x509_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
        VncEncryptionPolicy::RequireEncrypted => {
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
        VncEncryptionPolicy::PreferEncrypted => {
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
            if plain_allowed {
                candidates.push(VENCRYPT_AUTH_PLAIN);
            }
        }
        VncEncryptionPolicy::ServerChoice => {
            if plain_allowed {
                candidates.push(VENCRYPT_AUTH_PLAIN);
            }
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
        VncEncryptionPolicy::PreferUnencrypted => {
            if plain_allowed {
                candidates.push(VENCRYPT_AUTH_PLAIN);
            }
            push_encrypted_candidates(&mut candidates, plain_allowed, vnc_allowed, none_allowed);
        }
    }

    if let Some(selected) = candidates
        .into_iter()
        .find(|subtype| subtypes.contains(subtype))
    {
        return Ok(selected);
    }

    if let Some(selected) =
        select_relaxed_auto_vencrypt_subtype(subtypes, auth_mode, encryption_policy)
    {
        return Ok(selected);
    }

    Err(AppError::Other(format!(
        "No compatible VeNCrypt subtype for auth mode {} and encryption policy {} in {:?}",
        auth_mode.label(),
        encryption_policy.label(),
        subtypes
            .iter()
            .map(|subtype| vencrypt_subtype_name(*subtype))
            .collect::<Vec<_>>()
    )))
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
        VncAuthMode::RealVncRa2
        | VncAuthMode::RealVncRa2ne
        | VncAuthMode::UltraMsLogonIi
        | VncAuthMode::AppleArd => false,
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
    } else if matches!(auth_mode, VncAuthMode::Auto)
        && security_types.contains(&VNC_SECURITY_VNC_AUTH)
    {
        // Auto mode may still recover by prompting for a password after the
        // server selects classic VNC challenge auth.
        Some(VNC_SECURITY_VNC_AUTH)
    } else {
        None
    }
}

fn select_relaxed_auto_vencrypt_subtype(
    subtypes: &[u32],
    auth_mode: VncAuthMode,
    encryption_policy: VncEncryptionPolicy,
) -> Option<u32> {
    if !matches!(auth_mode, VncAuthMode::Auto) {
        return None;
    }

    let mut fallback = Vec::new();
    match encryption_policy {
        VncEncryptionPolicy::RequireX509 => {
            fallback.push(VENCRYPT_AUTH_X509_VNC);
        }
        VncEncryptionPolicy::RequireEncrypted
        | VncEncryptionPolicy::PreferEncrypted
        | VncEncryptionPolicy::ServerChoice
        | VncEncryptionPolicy::PreferUnencrypted => {
            fallback.push(VENCRYPT_AUTH_X509_VNC);
            fallback.push(VENCRYPT_AUTH_TLS_VNC);
        }
    }

    fallback
        .into_iter()
        .find(|subtype| subtypes.contains(subtype))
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
    let _ = auth_mode;
    Ok(())
}

fn is_proprietary_auth_mode(auth_mode: VncAuthMode) -> bool {
    matches!(
        auth_mode,
        VncAuthMode::RealVncRa2
            | VncAuthMode::RealVncRa2ne
            | VncAuthMode::UltraMsLogonIi
            | VncAuthMode::AppleArd
    )
}

fn select_proprietary_security_type(security_types: &[u8], auth_mode: VncAuthMode) -> Option<u8> {
    let wanted = match auth_mode {
        VncAuthMode::RealVncRa2 => [VNC_SECURITY_RA256, VNC_SECURITY_RA2].as_slice(),
        VncAuthMode::RealVncRa2ne => [VNC_SECURITY_RANE256, VNC_SECURITY_RA2NE].as_slice(),
        VncAuthMode::UltraMsLogonIi => [VNC_SECURITY_MSLOGON_II].as_slice(),
        VncAuthMode::AppleArd => [VNC_SECURITY_ARD].as_slice(),
        _ => return None,
    };
    wanted
        .iter()
        .copied()
        .find(|security_type| security_types.contains(security_type))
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
        VNC_SECURITY_RA2 => "RA2",
        VNC_SECURITY_RA2NE => "RA2ne",
        VNC_SECURITY_RA256 => "RA256",
        VNC_SECURITY_RANE256 => "RA2ne256",
        VNC_SECURITY_TIGHT => "Tight",
        VNC_SECURITY_VENCRYPT => "VeNCrypt",
        VNC_SECURITY_ARD => "AppleARD",
        VNC_SECURITY_MSLOGON_II => "MSLogonII",
        _ => "Unknown",
    }
}
