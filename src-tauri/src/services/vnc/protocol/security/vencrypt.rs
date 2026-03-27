use rustls::pki_types::ServerName;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::errors::{AppError, Result};
use crate::services::vnc::{VncTrustStore, VncTrustTarget};

use super::super::{
    VncSessionRequest, VncStream, VENCRYPT_AUTH_PLAIN, VENCRYPT_AUTH_TLS_NONE,
    VENCRYPT_AUTH_TLS_PLAIN, VENCRYPT_AUTH_TLS_VNC, VENCRYPT_AUTH_X509_NONE,
    VENCRYPT_AUTH_X509_PLAIN, VENCRYPT_AUTH_X509_VNC, VENCRYPT_VERSION_MAJOR,
    VENCRYPT_VERSION_MINOR,
};
use super::auth::{perform_plain_auth, perform_vnc_auth_challenge, read_security_result};
use super::selection::select_vencrypt_subtype;
use super::VncSecurityOutcome;

pub(super) async fn perform_vencrypt_security(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
) -> Result<VncSecurityOutcome> {
    let major = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VeNCrypt major version failed: {error}")))?;
    let minor = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VeNCrypt minor version failed: {error}")))?;

    if (major, minor) < (VENCRYPT_VERSION_MAJOR, VENCRYPT_VERSION_MINOR) {
        return Err(AppError::Other(format!(
            "Unsupported VeNCrypt version {major}.{minor}"
        )));
    }

    stream
        .write_u8(VENCRYPT_VERSION_MAJOR)
        .await
        .map_err(|error| {
            AppError::Other(format!("Write VeNCrypt major version failed: {error}"))
        })?;
    stream
        .write_u8(VENCRYPT_VERSION_MINOR)
        .await
        .map_err(|error| {
            AppError::Other(format!("Write VeNCrypt minor version failed: {error}"))
        })?;

    let accepted = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VeNCrypt version ack failed: {error}")))?;
    if accepted != 0 {
        return Err(AppError::Other(
            "VNC server rejected VeNCrypt version negotiation".to_string(),
        ));
    }

    let subtype_count = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VeNCrypt subtype count failed: {error}")))?;
    let mut subtypes = Vec::with_capacity(subtype_count as usize);
    for _ in 0..subtype_count {
        subtypes.push(
            stream.read_u32().await.map_err(|error| {
                AppError::Other(format!("Read VeNCrypt subtype failed: {error}"))
            })?,
        );
    }

    let subtype = select_vencrypt_subtype(
        &subtypes,
        request.auth_mode,
        request.encryption_policy,
        request.connection.username.is_some(),
        request.connection.password.is_some(),
    )?;
    if matches!(subtype, VENCRYPT_AUTH_TLS_VNC | VENCRYPT_AUTH_X509_VNC)
        && request.connection.password.is_none()
    {
        return Err(AppError::Other(
            "Password required for VNC authentication".to_string(),
        ));
    }
    stream.write_u32(subtype).await.map_err(|error| {
        AppError::Other(format!("Write VeNCrypt subtype selection failed: {error}"))
    })?;

    match subtype {
        VENCRYPT_AUTH_PLAIN => perform_plain_auth(
            stream,
            request.connection.username.as_deref(),
            request.connection.password.as_deref(),
        )
        .await
        .map(|_| VncSecurityOutcome {
            label: "VeNCrypt/Plain".to_string(),
            ..VncSecurityOutcome::default()
        }),
        VENCRYPT_AUTH_TLS_NONE => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            read_security_result(stream, "VeNCrypt/TLSNone")
                .await
                .map(|mut outcome| {
                    outcome.tls_server_name = Some(server_name_label.clone());
                    outcome
                })
        }
        VENCRYPT_AUTH_TLS_VNC => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            perform_vnc_auth_challenge(stream, request.connection.password.as_deref())
                .await
                .map(|_| VncSecurityOutcome {
                    label: "VeNCrypt/TLSVnc".to_string(),
                    tls_server_name: Some(server_name_label.clone()),
                })
        }
        VENCRYPT_AUTH_TLS_PLAIN => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            perform_plain_auth(
                stream,
                request.connection.username.as_deref(),
                request.connection.password.as_deref(),
            )
            .await
            .map(|_| VncSecurityOutcome {
                label: "VeNCrypt/TLSPlain".to_string(),
                tls_server_name: Some(server_name_label),
            })
        }
        VENCRYPT_AUTH_X509_NONE => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            read_security_result(stream, "VeNCrypt/X509None")
                .await
                .map(|mut outcome| {
                    outcome.tls_server_name = Some(server_name_label.clone());
                    outcome
                })
        }
        VENCRYPT_AUTH_X509_VNC => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            perform_vnc_auth_challenge(stream, request.connection.password.as_deref())
                .await
                .map(|_| VncSecurityOutcome {
                    label: "VeNCrypt/X509Vnc".to_string(),
                    tls_server_name: Some(server_name_label),
                })
        }
        VENCRYPT_AUTH_X509_PLAIN => {
            let server_name_label = upgrade_vencrypt_tls(
                stream,
                request,
                trust_store,
                "VNC server failed to initialize VeNCrypt TLS",
            )
            .await?;
            perform_plain_auth(
                stream,
                request.connection.username.as_deref(),
                request.connection.password.as_deref(),
            )
            .await
            .map(|_| VncSecurityOutcome {
                label: "VeNCrypt/X509Plain".to_string(),
                tls_server_name: Some(server_name_label),
            })
        }
        other => Err(AppError::Other(format!(
            "Unsupported VeNCrypt subtype after TLS upgrade: {other}"
        ))),
    }
}

async fn upgrade_vencrypt_tls(
    stream: &mut VncStream,
    request: &VncSessionRequest,
    trust_store: &VncTrustStore,
    not_ready_message: &str,
) -> Result<String> {
    let tls_ready = stream
        .read_u8()
        .await
        .map_err(|error| AppError::Other(format!("Read VeNCrypt TLS readiness failed: {error}")))?;
    if tls_ready == 0 {
        return Err(AppError::Other(not_ready_message.to_string()));
    }

    let (server_name, server_name_label) =
        vencrypt_server_name(request.tls_server_name.as_deref(), &request.connection.host)?;
    let trust_target = VncTrustTarget::from_parts(
        request.connection.host.clone(),
        request.connection.port,
        Some(server_name_label.clone()),
    );
    let upgraded = std::mem::replace(stream, VncStream::Closed);
    *stream = upgraded
        .upgrade_to_tls(
            server_name,
            &trust_target,
            trust_store,
            request.auth_certificate_path.as_deref(),
        )
        .await?;
    Ok(server_name_label)
}

fn vencrypt_server_name(
    override_name: Option<&str>,
    host: &str,
) -> Result<(ServerName<'static>, String)> {
    let server_name = override_name
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(host);

    if let Ok(ip) = server_name.parse::<std::net::IpAddr>() {
        Ok((ServerName::IpAddress(ip.into()), server_name.to_string()))
    } else {
        let label = server_name.to_string();
        ServerName::try_from(label.clone())
            .map(|server_name| (server_name, label))
            .map_err(|_| AppError::Other(format!("Invalid VNC TLS server name: {server_name}")))
    }
}
