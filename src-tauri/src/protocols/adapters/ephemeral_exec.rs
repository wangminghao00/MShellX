use std::sync::Arc;

use async_trait::async_trait;

use crate::core::runtime_session::{
    EphemeralExecRequest, EphemeralRemoteExecPort, EphemeralRemoteExecSession, RemoteExecResult,
};
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;
use crate::services::ssh::{SshClient, SshConnectionOptions};

#[derive(Clone)]
pub struct SshEphemeralExecPort {
    client: SshClient,
    realtime: WebSocketService,
}

impl SshEphemeralExecPort {
    #[must_use]
    pub fn new(client: SshClient, realtime: WebSocketService) -> Self {
        Self { client, realtime }
    }
}

#[async_trait]
impl EphemeralRemoteExecPort for SshEphemeralExecPort {
    async fn open(
        &self,
        request: EphemeralExecRequest,
    ) -> Result<Arc<dyn EphemeralRemoteExecSession>> {
        let session_id = self
            .client
            .connect(SshConnectionOptions {
                host: request.host,
                port: request.port,
                username: request.username,
                ssh_auth_mode: request.ssh_auth_mode,
                password: request.password,
                key_path: request.key_path,
                private_key: request.private_key,
                private_key_passphrase: request.private_key_passphrase,
                keepalive_seconds: request.keepalive_seconds,
                initial_rows: request.initial_rows,
                initial_cols: request.initial_cols,
                proxy: request.proxy,
                terminal_encoding: request.terminal_encoding,
                terminal_type: request.terminal_type,
                startup_command: request.startup_command,
                ssh_strict_host_key: request.ssh_strict_host_key,
            })
            .await?;

        Ok(Arc::new(SshEphemeralExecSession {
            session_id,
            client: self.client.clone(),
            realtime: self.realtime.clone(),
        }))
    }
}

#[derive(Clone)]
struct SshEphemeralExecSession {
    session_id: String,
    client: SshClient,
    realtime: WebSocketService,
}

#[async_trait]
impl EphemeralRemoteExecSession for SshEphemeralExecSession {
    async fn exec_with_status(&self, command: &str) -> Result<RemoteExecResult> {
        self.client
            .exec_with_status(&self.session_id, command)
            .await
    }

    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id).await;
        self.realtime.clear_terminal_session(&self.session_id);
        result
    }
}
