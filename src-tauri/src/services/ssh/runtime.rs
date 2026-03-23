use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

use dashmap::DashMap;
use russh::{
    client::{self, Handle},
    keys::PublicKey,
};
use russh_sftp::client::SftpSession;
use tokio::sync::{mpsc, watch, Mutex, RwLock};

use crate::errors::{AppError, Result};
use crate::infrastructure::runtime_events::RuntimeEventService;

use super::connect::connect_handle;
use super::forwarding;
use super::known_hosts::{SshKnownHostTarget, SshKnownHosts};
use super::shell;
use super::types::{PortForwardInfo, ShellCommand, SshSessionState};

pub(crate) struct ManagedSession {
    pub(crate) state: SshSessionState,
    pub(crate) runtime: RwLock<Arc<ConnectionRuntime>>,
}

pub(crate) struct ConnectionRuntime {
    pub(crate) handle: SharedClientHandle,
    pub(crate) shell: ShellRuntime,
    sftp: Mutex<Option<Arc<SftpSession>>>,
    remote_forwards: RemoteForwardRegistry,
}

#[derive(Clone)]
pub(crate) struct ShellRuntime {
    pub(crate) input_tx: mpsc::UnboundedSender<ShellCommand>,
    pub(crate) alive: Arc<AtomicBool>,
}

pub(crate) struct PortForwardHandle {
    pub(crate) info: PortForwardInfo,
    pub(crate) stop_tx: watch::Sender<bool>,
}

#[derive(Debug, Clone)]
pub(crate) struct RemoteForwardTarget {
    pub(crate) local_host: String,
    pub(crate) local_port: u16,
}

#[derive(Debug, Default, Clone)]
pub(crate) struct RemoteForwardRegistry {
    routes: Arc<DashMap<u16, RemoteForwardTarget>>,
}

#[derive(Clone)]
pub(crate) struct SshEventHandler {
    pub(crate) remote_forwards: RemoteForwardRegistry,
    pub(crate) host: String,
    pub(crate) port: u16,
    pub(crate) strict_host_key: bool,
    pub(crate) known_hosts: SshKnownHosts,
}

pub(crate) type SharedClientHandle = Arc<Mutex<Handle<SshEventHandler>>>;

impl ShellRuntime {
    pub(crate) fn send(&self, command: ShellCommand) -> Result<()> {
        if !self.is_alive() {
            return Err(AppError::Ssh("Shell session is closed".into()));
        }

        self.input_tx
            .send(command)
            .map_err(|error| AppError::Ssh(format!("Shell session is closed - {error}")))
    }

    pub(crate) fn is_alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }
}

impl RemoteForwardRegistry {
    pub(crate) fn insert(&self, port: u16, target: RemoteForwardTarget) {
        self.routes.insert(port, target);
    }

    pub(crate) fn get(&self, port: u16) -> Option<RemoteForwardTarget> {
        self.routes.get(&port).map(|entry| entry.value().clone())
    }

    pub(crate) fn remove(&self, port: u16) {
        self.routes.remove(&port);
    }

    pub(crate) fn clear(&self) {
        self.routes.clear();
    }
}

impl client::Handler for SshEventHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKey,
    ) -> std::result::Result<bool, Self::Error> {
        let key_type = server_public_key.algorithm().as_str().to_string();
        let fingerprint = server_public_key
            .fingerprint(russh::keys::HashAlg::Sha256)
            .to_string();
        let target = SshKnownHostTarget::new(&self.host, self.port);

        let approved = self
            .known_hosts
            .is_approved(&target, &key_type, &fingerprint)
            .map_err(|error| {
                russh::Error::InvalidConfig(format!("SSH host key validation failed: {error}"))
            })?;
        if approved {
            let _ = self
                .known_hosts
                .note_approved_usage(&target, &key_type, &fingerprint);
            return Ok(true);
        }

        let existing = self
            .known_hosts
            .list_for_target(&target, &key_type)
            .map_err(|error| {
                russh::Error::InvalidConfig(format!("SSH host key validation failed: {error}"))
            })?;

        if existing.is_empty() {
            // Use TOFU on first-seen host key for better operability.
            // strict_host_key still applies to later mismatch checks.
            self.known_hosts
                .approve(&target, &key_type, &fingerprint)
                .map_err(|error| {
                    russh::Error::InvalidConfig(format!("SSH host key approval failed: {error}"))
                })?;
            return Ok(true);
        }

        let known_fingerprints = existing
            .iter()
            .map(|record| record.fingerprint_sha256.as_str())
            .collect::<Vec<_>>()
            .join(", ");

        if self.strict_host_key {
            return Err(russh::Error::InvalidConfig(format!(
                "SSH host key mismatch for {}:{} ({} {}). Known: {}",
                self.host, self.port, key_type, fingerprint, known_fingerprints
            )));
        }

        log::warn!(
            "SSH host key changed for {}:{} ({} {}). Known fingerprints: {}. Continue by warn-only policy.",
            self.host,
            self.port,
            key_type,
            fingerprint,
            known_fingerprints
        );
        self.known_hosts
            .approve(&target, &key_type, &fingerprint)
            .map_err(|error| {
                russh::Error::InvalidConfig(format!("SSH host key approval failed: {error}"))
            })?;
        Ok(true)
    }

    async fn server_channel_open_forwarded_tcpip(
        &mut self,
        channel: russh::Channel<client::Msg>,
        _connected_address: &str,
        connected_port: u32,
        _originator_address: &str,
        _originator_port: u32,
        _session: &mut client::Session,
    ) -> std::result::Result<(), Self::Error> {
        let Some(port) = u16::try_from(connected_port).ok() else {
            let _ = channel.close().await;
            return Ok(());
        };

        let Some(target) = self.remote_forwards.get(port) else {
            let _ = channel.close().await;
            return Ok(());
        };

        tokio::spawn(async move {
            if let Err(error) =
                forwarding::bridge_remote_forward(channel, &target.local_host, target.local_port)
                    .await
            {
                log::warn!("Bridge remote forward failed: {}", error);
            }
        });

        Ok(())
    }
}

impl ConnectionRuntime {
    pub(crate) async fn create(
        session_id: &str,
        state: &SshSessionState,
        runtime_events: RuntimeEventService,
    ) -> Result<Arc<Self>> {
        let remote_forwards = RemoteForwardRegistry::default();
        let handle = connect_handle(state, remote_forwards.clone()).await?;
        let handle = Arc::new(Mutex::new(handle));
        let shell = shell::start_shell(
            session_id.to_string(),
            handle.clone(),
            state.initial_rows.unwrap_or(32),
            state.initial_cols.unwrap_or(120),
            state.terminal_type.clone(),
            state.startup_command.clone(),
            state.terminal_encoding.clone(),
            runtime_events,
        )
        .await?;

        Ok(Arc::new(Self {
            handle,
            shell,
            sftp: Mutex::new(None),
            remote_forwards,
        }))
    }

    pub(crate) async fn get_or_create_sftp(&self) -> Result<Arc<SftpSession>> {
        let mut guard = self.sftp.lock().await;
        if let Some(existing) = guard.as_ref() {
            return Ok(existing.clone());
        }

        let channel = {
            let handle = self.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|error| AppError::Ssh(format!("Open SFTP channel failed - {error}")))?
        };

        channel
            .request_subsystem(true, "sftp")
            .await
            .map_err(|error| AppError::Ssh(format!("Start SFTP subsystem failed - {error}")))?;

        let sftp = Arc::new(
            SftpSession::new(channel.into_stream())
                .await
                .map_err(|error| AppError::Ssh(format!("Create SFTP session failed - {error}")))?,
        );

        *guard = Some(sftp.clone());
        Ok(sftp)
    }

    pub(crate) async fn invalidate_sftp(&self) {
        self.sftp.lock().await.take();
    }

    pub(crate) async fn register_remote_forward(
        &self,
        remote_host: &str,
        remote_port: u16,
        local_host: &str,
        local_port: u16,
    ) -> Result<u16> {
        let bound_port = {
            let mut handle = self.handle.lock().await;
            handle
                .tcpip_forward(remote_host.to_string(), u32::from(remote_port))
                .await
                .map_err(|error| {
                    AppError::SshNetwork(format!(
                        "Create remote forwarding listener failed - {error}"
                    ))
                })?
        };

        let bound_port = u16::try_from(bound_port)
            .map_err(|_| AppError::SshNetwork("Remote forwarding port out of range".into()))?;

        self.remote_forwards.insert(
            bound_port,
            RemoteForwardTarget {
                local_host: local_host.to_string(),
                local_port,
            },
        );

        Ok(bound_port)
    }

    pub(crate) async fn cancel_remote_forward(
        &self,
        remote_host: &str,
        remote_port: u16,
    ) -> Result<()> {
        self.remote_forwards.remove(remote_port);

        let handle = self.handle.lock().await;
        handle
            .cancel_tcpip_forward(remote_host.to_string(), u32::from(remote_port))
            .await
            .map_err(|error| {
                AppError::SshNetwork(format!("Cancel remote forwarding failed - {error}"))
            })
    }

    pub(crate) async fn shutdown(&self) {
        let _ = self.shell.send(ShellCommand::Close);
        self.remote_forwards.clear();
        self.invalidate_sftp().await;

        let handle = self.handle.lock().await;
        if !handle.is_closed() {
            let _ = handle
                .disconnect(russh::Disconnect::ByApplication, "mshellx disconnect", "en")
                .await;
        }
    }
}



