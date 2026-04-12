//! SSH client implementation built on russh and russh-sftp.

use std::sync::Arc;

use dashmap::DashMap;
use russh_sftp::client::SftpSession;

use crate::core::runtime_session::RemoteExecResult;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::sftp::{SftpFileInfo, SftpTextFile, TransferQueue};
use crate::utils;

use super::encoding::{decode_bytes, encode_text};
use super::forwarding;
use super::runtime::{ConnectionRuntime, ManagedSession, PortForwardHandle, RemoteForwardRegistry};
use super::sftp_ops;
use super::types::{
    PortForwardInfo, ShellCommand, ShellEventSnapshot, SshConnectionOptions, SshSessionState,
};

#[derive(Clone)]
pub struct SshClient {
    pub(crate) realtime: WebSocketService,
    pub(crate) sessions: Arc<DashMap<String, Arc<ManagedSession>>>,
    pub(crate) forwards: Arc<DashMap<String, PortForwardHandle>>,
    pub(crate) transfer_queue: TransferQueue,
}

impl SshClient {
    #[must_use]
    pub fn new(realtime: WebSocketService) -> Self {
        Self {
            realtime,
            sessions: Arc::new(DashMap::new()),
            forwards: Arc::new(DashMap::new()),
            transfer_queue: TransferQueue::new(6),
        }
    }

    pub async fn connect(&self, opts: SshConnectionOptions) -> Result<String> {
        let session_id = utils::generate_id();
        let state = SshSessionState::from(opts);
        let runtime = ConnectionRuntime::create(&session_id, &state, self.realtime.clone()).await?;

        self.sessions.insert(
            session_id.clone(),
            Arc::new(ManagedSession {
                state,
                runtime: tokio::sync::RwLock::new(runtime),
            }),
        );

        Ok(session_id)
    }

    pub async fn disconnect(&self, session_id: &str) -> Result<()> {
        let forward_ids = self
            .forwards
            .iter()
            .filter_map(|entry| {
                (entry.info.session_id == session_id).then_some(entry.key().clone())
            })
            .collect::<Vec<_>>();

        for forward_id in forward_ids {
            let _ = self.stop_forward(&forward_id).await;
        }

        let session = self
            .sessions
            .remove(session_id)
            .map(|(_, session)| session)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;

        let runtime = session.runtime.read().await.clone();
        runtime.shutdown().await;
        Ok(())
    }

    pub async fn shutdown_all(&self) {
        let session_ids = self
            .sessions
            .iter()
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();

        for session_id in session_ids {
            let _ = self.disconnect(&session_id).await;
        }
    }

    pub async fn reconnect(&self, session_id: &str) -> Result<String> {
        let session = self.get_session(session_id)?;
        let remote_forwards = self
            .forwards
            .iter()
            .filter_map(|entry| {
                (entry.info.session_id == session_id && entry.info.direction == "remote")
                    .then_some((entry.key().clone(), entry.info.clone()))
            })
            .collect::<Vec<_>>();

        let new_runtime =
            ConnectionRuntime::create(session_id, &session.state, self.realtime.clone()).await?;
        let old_runtime = {
            let mut runtime = session.runtime.write().await;
            let old = runtime.clone();
            *runtime = new_runtime.clone();
            old
        };

        old_runtime.shutdown().await;
        self.restore_remote_forwards(session_id, &new_runtime, remote_forwards)
            .await;

        Ok(session_id.to_string())
    }

    pub async fn exec_with_status(
        &self,
        session_id: &str,
        command: &str,
    ) -> Result<RemoteExecResult> {
        let session = self.get_session(session_id)?;
        let encoding = session.state.terminal_encoding.clone();
        let runtime = self.get_runtime(session_id).await?;
        let encoded_command = encode_text(command, Some(encoding.as_str()));
        let mut channel = {
            let handle = runtime.handle.lock().await;
            handle
                .channel_open_session()
                .await
                .map_err(|error| AppError::Ssh(format!("Open exec channel failed - {error}")))?
        };

        channel
            .exec(true, encoded_command)
            .await
            .map_err(|error| AppError::Ssh(format!("Execute remote command failed - {error}")))?;

        let mut stdout = Vec::new();
        let mut stderr = Vec::new();
        let mut exit_status: Option<u32> = None;
        let mut exit_signal: Option<String> = None;

        while let Some(message) = channel.wait().await {
            match message {
                russh::ChannelMsg::Data { data } => stdout.extend_from_slice(&data),
                russh::ChannelMsg::ExtendedData { data, .. } => stderr.extend_from_slice(&data),
                russh::ChannelMsg::ExitStatus {
                    exit_status: status,
                } => {
                    exit_status = Some(status);
                }
                russh::ChannelMsg::ExitSignal { signal_name, .. } => {
                    exit_signal = Some(format!("{signal_name:?}"));
                }
                russh::ChannelMsg::Close | russh::ChannelMsg::Eof => break,
                _ => {}
            }
        }

        Ok(build_exec_result(
            stdout,
            stderr,
            Some(encoding.as_str()),
            exit_status,
            exit_signal,
        ))
    }

    pub async fn exec_ephemeral(
        &self,
        opts: SshConnectionOptions,
        command: &str,
    ) -> Result<RemoteExecResult> {
        let state = SshSessionState::from(opts);
        let encoding = state.terminal_encoding.clone();
        let handle =
            super::connect::connect_handle(&state, RemoteForwardRegistry::default()).await?;
        let encoded_command = encode_text(command, Some(encoding.as_str()));

        let mut channel = handle
            .channel_open_session()
            .await
            .map_err(|error| AppError::Ssh(format!("Open exec channel failed - {error}")))?;

        channel
            .exec(true, encoded_command)
            .await
            .map_err(|error| AppError::Ssh(format!("Execute remote command failed - {error}")))?;

        let mut stdout = Vec::new();
        let mut stderr = Vec::new();
        let mut exit_status: Option<u32> = None;
        let mut exit_signal: Option<String> = None;

        while let Some(message) = channel.wait().await {
            match message {
                russh::ChannelMsg::Data { data } => stdout.extend_from_slice(&data),
                russh::ChannelMsg::ExtendedData { data, .. } => stderr.extend_from_slice(&data),
                russh::ChannelMsg::ExitStatus {
                    exit_status: status,
                } => {
                    exit_status = Some(status);
                }
                russh::ChannelMsg::ExitSignal { signal_name, .. } => {
                    exit_signal = Some(format!("{signal_name:?}"));
                }
                russh::ChannelMsg::Close | russh::ChannelMsg::Eof => break,
                _ => {}
            }
        }

        if !handle.is_closed() {
            let _ = handle
                .disconnect(
                    russh::Disconnect::ByApplication,
                    "mshellx ephemeral exec",
                    "en",
                )
                .await;
        }

        Ok(build_exec_result(
            stdout,
            stderr,
            Some(encoding.as_str()),
            exit_status,
            exit_signal,
        ))
    }

    pub async fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let runtime = self.get_runtime(session_id).await?;
        runtime.shell.send(ShellCommand::Input(data.to_string()))
    }

    pub async fn resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        let runtime = self.get_runtime(session_id).await?;
        runtime.shell.send(ShellCommand::Resize(rows, cols))
    }

    pub async fn check_connection(&self, session_id: &str) -> Result<bool> {
        let runtime = self.get_runtime(session_id).await?;
        let handle = runtime.handle.lock().await;
        Ok(runtime.shell.is_alive() && !handle.is_closed())
    }

    pub async fn get_shell_event_snapshot(&self, session_id: &str) -> Result<ShellEventSnapshot> {
        let _ = self.get_runtime(session_id).await?;
        Ok(self.realtime.snapshot_buffer(session_id))
    }

    pub async fn start_local_forward(
        &self,
        session_id: &str,
        local_host: &str,
        local_port: u16,
        remote_host: &str,
        remote_port: u16,
    ) -> Result<PortForwardInfo> {
        forwarding::start_local_forward(
            self,
            session_id,
            local_host,
            local_port,
            remote_host,
            remote_port,
        )
        .await
    }

    pub async fn stop_forward(&self, forward_id: &str) -> Result<()> {
        forwarding::stop_forward(self, forward_id).await
    }

    pub async fn start_remote_forward(
        &self,
        session_id: &str,
        remote_host: &str,
        remote_port: u16,
        local_host: &str,
        local_port: u16,
    ) -> Result<PortForwardInfo> {
        forwarding::start_remote_forward(
            self,
            session_id,
            remote_host,
            remote_port,
            local_host,
            local_port,
        )
        .await
    }

    pub fn list_forwards(&self) -> Vec<PortForwardInfo> {
        self.forwards
            .iter()
            .map(|entry| entry.info.clone())
            .collect()
    }

    pub async fn sftp_list_dir(&self, session_id: &str, path: &str) -> Result<Vec<SftpFileInfo>> {
        sftp_ops::sftp_list_dir(self, session_id, path).await
    }

    pub async fn sftp_stat(&self, session_id: &str, path: &str) -> Result<SftpFileInfo> {
        sftp_ops::sftp_stat(self, session_id, path).await
    }

    pub async fn sftp_create_dir(&self, session_id: &str, path: &str) -> Result<()> {
        sftp_ops::sftp_create_dir(self, session_id, path).await
    }

    pub async fn sftp_create_file(&self, session_id: &str, path: &str) -> Result<()> {
        sftp_ops::sftp_create_file(self, session_id, path).await
    }

    pub async fn sftp_delete(&self, session_id: &str, path: &str, is_dir: bool) -> Result<()> {
        sftp_ops::sftp_delete(self, session_id, path, is_dir).await
    }

    pub async fn sftp_rename(
        &self,
        session_id: &str,
        old_path: &str,
        new_path: &str,
    ) -> Result<()> {
        sftp_ops::sftp_rename(self, session_id, old_path, new_path).await
    }

    pub async fn sftp_read_file(&self, session_id: &str, path: &str) -> Result<SftpTextFile> {
        sftp_ops::sftp_read_file(self, session_id, path).await
    }

    pub async fn sftp_write_file(&self, session_id: &str, path: &str, content: &str) -> Result<()> {
        sftp_ops::sftp_write_file(self, session_id, path, content).await
    }

    pub async fn sftp_upload(
        &self,
        session_id: &str,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        sftp_ops::sftp_upload(self, session_id, local_path, remote_path, task_id).await
    }

    pub async fn sftp_download(
        &self,
        session_id: &str,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        sftp_ops::sftp_download(self, session_id, remote_path, local_path, task_id).await
    }

    pub fn clear_finished_transfers(&self) -> usize {
        self.transfer_queue.clear_finished()
    }

    pub(crate) fn get_session(&self, session_id: &str) -> Result<Arc<ManagedSession>> {
        self.sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))
    }

    pub(crate) async fn get_runtime(&self, session_id: &str) -> Result<Arc<ConnectionRuntime>> {
        Ok(self.get_session(session_id)?.runtime.read().await.clone())
    }

    pub(crate) async fn get_or_create_sftp(&self, session_id: &str) -> Result<Arc<SftpSession>> {
        self.get_runtime(session_id)
            .await?
            .get_or_create_sftp()
            .await
    }

    pub(crate) async fn invalidate_sftp(&self, session_id: &str) {
        if let Ok(runtime) = self.get_runtime(session_id).await {
            runtime.invalidate_sftp().await;
        }
    }

    async fn restore_remote_forwards(
        &self,
        session_id: &str,
        runtime: &Arc<ConnectionRuntime>,
        forwards: Vec<(String, PortForwardInfo)>,
    ) {
        for (forward_id, info) in forwards {
            match runtime
                .register_remote_forward(
                    &info.remote_host,
                    info.remote_port,
                    &info.local_host,
                    info.local_port,
                )
                .await
            {
                Ok(bound_port) => {
                    if let Some(mut entry) = self.forwards.get_mut(&forward_id) {
                        entry.info.remote_port = bound_port;
                    }
                }
                Err(error) => {
                    log::warn!(
                        "Restore remote forward failed: session_id={}, forward_id={}, error={}",
                        session_id,
                        forward_id,
                        error
                    );
                    self.forwards.remove(&forward_id);
                }
            }
        }
    }
}

fn build_exec_result(
    stdout: Vec<u8>,
    stderr: Vec<u8>,
    encoding: Option<&str>,
    exit_status: Option<u32>,
    signal: Option<String>,
) -> RemoteExecResult {
    let stdout_text = decode_bytes(&stdout, encoding);
    let stderr_text = decode_bytes(&stderr, encoding);
    let mut combined = stdout_text.clone();
    if !stderr_text.is_empty() {
        if !combined.is_empty() && !combined.ends_with('\n') {
            combined.push('\n');
        }
        combined.push_str(&stderr_text);
    }

    RemoteExecResult {
        stdout: stdout_text,
        stderr: stderr_text,
        combined,
        exit_code: exit_status.map(|code| code as i32),
        signal,
    }
}
