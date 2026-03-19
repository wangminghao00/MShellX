use std::net::SocketAddr;

use tokio::io::copy_bidirectional;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::watch;

use crate::errors::{AppError, Result};
use crate::utils;

use super::client::SshClient;
use super::runtime::PortForwardHandle;
use super::types::PortForwardInfo;

pub(crate) async fn start_local_forward(
    client: &SshClient,
    session_id: &str,
    local_host: &str,
    local_port: u16,
    remote_host: &str,
    remote_port: u16,
) -> Result<PortForwardInfo> {
    client.get_session(session_id)?;

    let listener = TcpListener::bind((local_host, local_port))
        .await
        .map_err(|error| {
            AppError::SshNetwork(format!("Bind local forward listener failed - {error}"))
        })?;
    let bound_local_port = listener
        .local_addr()
        .map(|addr| addr.port())
        .unwrap_or(local_port);

    let forward_id = utils::generate_id();
    let info = PortForwardInfo {
        id: forward_id.clone(),
        session_id: session_id.to_string(),
        direction: "local".to_string(),
        local_host: local_host.to_string(),
        local_port: bound_local_port,
        remote_host: remote_host.to_string(),
        remote_port,
    };

    let (stop_tx, mut stop_rx) = watch::channel(false);
    let client_clone = client.clone();
    let session_id = session_id.to_string();
    let remote_host = remote_host.to_string();

    tokio::spawn(async move {
        loop {
            tokio::select! {
                changed = stop_rx.changed() => {
                    if changed.is_err() || *stop_rx.borrow() {
                        break;
                    }
                }
                accepted = listener.accept() => match accepted {
                    Ok((stream, _)) => {
                        let client = client_clone.clone();
                        let session_id = session_id.clone();
                        let remote_host = remote_host.clone();
                        tokio::spawn(async move {
                            if let Err(error) = bridge_local_forward(client, &session_id, stream, &remote_host, remote_port).await {
                                log::warn!("Bridge local forward failed: {}", error);
                            }
                        });
                    }
                    Err(error) => {
                        log::warn!("Accept local forward connection failed: {}", error);
                        break;
                    }
                }
            }
        }
    });

    client.forwards.insert(
        forward_id,
        PortForwardHandle {
            info: info.clone(),
            stop_tx,
        },
    );

    Ok(info)
}

pub(crate) async fn start_remote_forward(
    client: &SshClient,
    session_id: &str,
    remote_host: &str,
    remote_port: u16,
    local_host: &str,
    local_port: u16,
) -> Result<PortForwardInfo> {
    let runtime = client.get_runtime(session_id).await?;
    let bound_port = runtime
        .register_remote_forward(remote_host, remote_port, local_host, local_port)
        .await?;

    let forward_id = utils::generate_id();
    let info = PortForwardInfo {
        id: forward_id.clone(),
        session_id: session_id.to_string(),
        direction: "remote".to_string(),
        local_host: local_host.to_string(),
        local_port,
        remote_host: remote_host.to_string(),
        remote_port: bound_port,
    };

    let (stop_tx, _) = watch::channel(false);
    client.forwards.insert(
        forward_id,
        PortForwardHandle {
            info: info.clone(),
            stop_tx,
        },
    );

    Ok(info)
}

pub(crate) async fn stop_forward(client: &SshClient, forward_id: &str) -> Result<()> {
    let handle = client
        .forwards
        .remove(forward_id)
        .map(|(_, handle)| handle)
        .ok_or_else(|| AppError::Other(format!("Port forward not found: {forward_id}")))?;

    let _ = handle.stop_tx.send(true);

    if handle.info.direction == "remote" {
        if let Ok(runtime) = client.get_runtime(&handle.info.session_id).await {
            let _ = runtime
                .cancel_remote_forward(&handle.info.remote_host, handle.info.remote_port)
                .await;
        }
    }

    Ok(())
}

pub(crate) async fn bridge_local_forward(
    client: SshClient,
    session_id: &str,
    mut local_stream: TcpStream,
    remote_host: &str,
    remote_port: u16,
) -> Result<()> {
    let runtime = client.get_runtime(session_id).await?;
    let peer_addr = local_stream.peer_addr().ok();
    let (origin_host, origin_port) = originator(peer_addr);

    let channel = {
        let handle = runtime.handle.lock().await;
        handle
            .channel_open_direct_tcpip(
                remote_host.to_string(),
                u32::from(remote_port),
                origin_host,
                u32::from(origin_port),
            )
            .await
            .map_err(|error| {
                AppError::SshNetwork(format!("Open direct tcpip channel failed - {error}"))
            })?
    };

    let mut ssh_stream = channel.into_stream();
    copy_bidirectional(&mut local_stream, &mut ssh_stream)
        .await
        .map_err(|error| {
            AppError::SshNetwork(format!("Bridge local forward stream failed - {error}"))
        })?;

    Ok(())
}

pub(crate) async fn bridge_remote_forward(
    channel: russh::Channel<russh::client::Msg>,
    local_host: &str,
    local_port: u16,
) -> Result<()> {
    let mut local_stream = TcpStream::connect((local_host, local_port))
        .await
        .map_err(|error| {
            AppError::SshNetwork(format!(
                "Connect local target for remote forward failed - {error}"
            ))
        })?;

    let mut ssh_stream = channel.into_stream();
    copy_bidirectional(&mut local_stream, &mut ssh_stream)
        .await
        .map_err(|error| {
            AppError::SshNetwork(format!("Bridge remote forward stream failed - {error}"))
        })?;

    Ok(())
}

fn originator(address: Option<SocketAddr>) -> (String, u16) {
    match address {
        Some(SocketAddr::V4(addr)) => (addr.ip().to_string(), addr.port()),
        Some(SocketAddr::V6(addr)) => (addr.ip().to_string(), addr.port()),
        None => ("127.0.0.1".into(), 0),
    }
}
