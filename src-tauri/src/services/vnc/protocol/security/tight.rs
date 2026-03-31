use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::VncAuthMode;

use super::super::{VncStream, VNC_SECURITY_NONE, VNC_SECURITY_VNC_AUTH};
use super::auth::{perform_vnc_auth_challenge, read_security_result};
use super::VncSecurityOutcome;

#[derive(Debug, Clone)]
struct TightCapability {
    code: u32,
    vendor: [u8; 4],
    signature: [u8; 8],
}

pub(super) async fn perform_tight_security(
    stream: &mut VncStream,
    auth_mode: VncAuthMode,
    password: Option<&str>,
) -> Result<VncSecurityOutcome> {
    let tunnel_count = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight tunnel count failed: {error}")))?;
    let tunnels = read_tight_capabilities(stream, tunnel_count, "tunnel").await?;
    if tunnel_count > 0 {
        let notunnel = tunnels
            .iter()
            .find(|cap| cap.vendor == *b"TGHT" && cap.signature == *b"NOTUNNEL")
            .ok_or_else(|| {
                AppError::Other("VNC Tight server requires unsupported tunnel types".to_string())
            })?;
        stream.write_u32(notunnel.code).await.map_err(|error| {
            AppError::Other(format!("Write VNC Tight tunnel selection failed: {error}"))
        })?;
    }

    let auth_count = stream
        .read_u32()
        .await
        .map_err(|error| AppError::Other(format!("Read VNC Tight auth count failed: {error}")))?;
    if auth_count == 0 {
        return read_security_result(stream, "Tight/None").await;
    }

    let auth_types = read_tight_capabilities(stream, auth_count, "auth").await?;
    let supports_vnc = auth_types
        .iter()
        .any(|cap| cap.vendor == *b"STDV" && cap.signature == *b"VNCAUTH_");
    let supports_none = auth_types
        .iter()
        .any(|cap| cap.vendor == *b"STDV" && cap.signature == *b"NOAUTH__");
    let selected = match auth_mode {
        VncAuthMode::Auto => {
            if password.is_some() && supports_vnc {
                VNC_SECURITY_VNC_AUTH
            } else if supports_none {
                VNC_SECURITY_NONE
            } else if supports_vnc {
                VNC_SECURITY_VNC_AUTH
            } else {
                return Err(AppError::Other(
                    "VNC Tight server offered no compatible sub-auth types".to_string(),
                ));
            }
        }
        VncAuthMode::VncPassword => {
            if supports_vnc {
                VNC_SECURITY_VNC_AUTH
            } else {
                return Err(AppError::Other(
                    "VNC auth mode requires Tight/VNC password authentication, but server did not offer it".to_string(),
                ));
            }
        }
        VncAuthMode::None => {
            if supports_none {
                VNC_SECURITY_NONE
            } else {
                return Err(AppError::Other(
                    "VNC auth mode requires no-authentication, but Tight server did not offer it"
                        .to_string(),
                ));
            }
        }
        VncAuthMode::UserPass => {
            return Err(AppError::Other(
                "Tight security does not support username/password authentication".to_string(),
            ));
        }
        VncAuthMode::RealVncRa2
        | VncAuthMode::RealVncRa2ne
        | VncAuthMode::UltraMsLogonIi
        | VncAuthMode::AppleArd => {
            return Err(AppError::Other(
                "Tight security does not support the selected proprietary VNC authentication"
                    .to_string(),
            ));
        }
    };
    if selected == VNC_SECURITY_VNC_AUTH && password.is_none() {
        return Err(AppError::Other(
            "Password required for VNC authentication".to_string(),
        ));
    }

    stream
        .write_u32(u32::from(selected))
        .await
        .map_err(|error| {
            AppError::Other(format!("Write VNC Tight auth selection failed: {error}"))
        })?;

    match selected {
        VNC_SECURITY_NONE => read_security_result(stream, "Tight/None").await,
        VNC_SECURITY_VNC_AUTH => {
            perform_vnc_auth_challenge(stream, password)
                .await
                .map(|_| VncSecurityOutcome {
                    label: "Tight/VNC Authentication".to_string(),
                    ..VncSecurityOutcome::default()
                })
        }
        other => Err(AppError::Other(format!(
            "Unsupported VNC Tight sub-auth type: {other}"
        ))),
    }
}

async fn read_tight_capabilities(
    stream: &mut VncStream,
    count: u32,
    kind: &str,
) -> Result<Vec<TightCapability>> {
    let mut capabilities = Vec::with_capacity(count as usize);
    for _ in 0..count {
        let code = stream.read_u32().await.map_err(|error| {
            AppError::Other(format!(
                "Read VNC Tight {kind} capability code failed: {error}"
            ))
        })?;
        let mut vendor = [0_u8; 4];
        stream.read_exact(&mut vendor).await.map_err(|error| {
            AppError::Other(format!(
                "Read VNC Tight {kind} capability vendor failed: {error}"
            ))
        })?;
        let mut signature = [0_u8; 8];
        stream.read_exact(&mut signature).await.map_err(|error| {
            AppError::Other(format!(
                "Read VNC Tight {kind} capability signature failed: {error}"
            ))
        })?;
        capabilities.push(TightCapability {
            code,
            vendor,
            signature,
        });
    }
    Ok(capabilities)
}
