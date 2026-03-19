use std::sync::Arc;
use std::time::Duration;

use russh::{
    client::{self, Handle},
    keys::{self, PrivateKeyWithHashAlg},
};

use crate::errors::{AppError, Result};
use crate::services::proxy::connect_tcp_async;

use super::runtime::{RemoteForwardRegistry, SshEventHandler};
use super::types::SshSessionState;
use crate::types::SshAuthMode;

const SSH_CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
pub(super) async fn connect_handle(
    state: &SshSessionState,
    remote_forwards: RemoteForwardRegistry,
) -> Result<Handle<SshEventHandler>> {
    let keepalive_interval = state
        .keepalive_seconds
        .and_then(|seconds| (seconds > 0).then_some(Duration::from_secs(seconds)));
    let config = Arc::new(client::Config {
        keepalive_interval,
        keepalive_max: 3,
        nodelay: true,
        ..Default::default()
    });

    let handler = SshEventHandler {
        remote_forwards,
        host: state.host.clone(),
        port: state.port,
        strict_host_key: state.ssh_strict_host_key,
        known_hosts: super::known_hosts::SshKnownHosts::new(),
    };
    let socket = connect_tcp_async(
        &state.host,
        state.port,
        state.proxy.as_ref(),
        SSH_CONNECT_TIMEOUT,
    )
    .await
    .map_err(|error| AppError::SshNetwork(error.to_string()))?;
    let mut handle = client::connect_stream(config, socket, handler)
        .await
        .map_err(|error| AppError::SshNetwork(format!("Connect SSH session failed - {error}")))?;

    authenticate_handle(&mut handle, state).await?;
    Ok(handle)
}

async fn authenticate_handle(
    handle: &mut Handle<SshEventHandler>,
    state: &SshSessionState,
) -> Result<()> {
    match state.ssh_auth_mode {
        SshAuthMode::Password => {
            let Some(password) = state.password.as_deref().filter(|value| !value.is_empty()) else {
                return Err(AppError::SshAuth(
                    "Password authentication requires a non-empty password".into(),
                ));
            };

            let result = handle
                .authenticate_password(&state.username, password)
                .await
                .map_err(|error| {
                    AppError::SshAuth(format!("Password authentication failed - {error}"))
                })?;

            if result.success() {
                return Ok(());
            }

            Err(AppError::SshAuth("Password authentication failed".into()))
        }
        SshAuthMode::PrivateKey => {
            let Some(private_key) = resolve_private_key(state)? else {
                return Err(AppError::SshAuth(
                    "Private key authentication requires key content or key path".into(),
                ));
            };

            let hash_alg = handle
                .best_supported_rsa_hash()
                .await
                .map_err(|error| {
                    AppError::SshAuth(format!("Resolve RSA hash algorithm failed - {error}"))
                })?
                .flatten();

            let result = handle
                .authenticate_publickey(
                    &state.username,
                    PrivateKeyWithHashAlg::new(Arc::new(private_key), hash_alg),
                )
                .await
                .map_err(|error| {
                    AppError::SshAuth(format!("Private key authentication failed - {error}"))
                })?;

            if result.success() {
                return Ok(());
            }

            Err(AppError::SshAuth(
                "Private key authentication failed".into(),
            ))
        }
        SshAuthMode::KeyboardInteractive => {
            let mut response = handle
                .authenticate_keyboard_interactive_start(&state.username, Option::<String>::None)
                .await
                .map_err(|error| {
                    AppError::SshAuth(format!(
                        "Keyboard interactive authentication failed - {error}"
                    ))
                })?;

            loop {
                match response {
                    russh::client::KeyboardInteractiveAuthResponse::Success => return Ok(()),
                    russh::client::KeyboardInteractiveAuthResponse::Failure { .. } => {
                        return Err(AppError::SshAuth(
                            "Keyboard interactive authentication failed".into(),
                        ));
                    }
                    russh::client::KeyboardInteractiveAuthResponse::InfoRequest {
                        prompts, ..
                    } => {
                        let response_value = state.password.clone().unwrap_or_default();
                        let answers = prompts
                            .into_iter()
                            .map(|_| response_value.clone())
                            .collect::<Vec<_>>();
                        response = handle
                            .authenticate_keyboard_interactive_respond(answers)
                            .await
                            .map_err(|error| {
                                AppError::SshAuth(format!(
                                    "Keyboard interactive authentication failed - {error}"
                                ))
                            })?;
                    }
                }
            }
        }
    }
}

fn resolve_private_key(state: &SshSessionState) -> Result<Option<russh::keys::PrivateKey>> {
    let passphrase = state.private_key_passphrase.as_deref();
    if let Some(private_key) = state
        .private_key
        .as_deref()
        .filter(|value| !value.is_empty())
    {
        let key = keys::decode_secret_key(private_key, passphrase).map_err(|error| {
            AppError::SshAuth(format!("Parse inline private key failed - {error}"))
        })?;
        return Ok(Some(key));
    }

    if let Some(key_path) = state.key_path.as_deref().filter(|value| !value.is_empty()) {
        let key = keys::load_secret_key(std::path::Path::new(key_path), passphrase)
            .map_err(|error| AppError::SshAuth(format!("Load key file failed - {error}")))?;
        return Ok(Some(key));
    }

    Ok(None)
}
