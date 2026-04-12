use async_trait::async_trait;

use crate::core::runtime_session::{RuntimeSessionControlPort, TerminalSessionPort};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;
use crate::services::serial::SerialClient;
use crate::services::{MoshClient, RloginClient, TelnetClient};
use super::{reconnect_with_policy, ReconnectPolicy};

#[derive(Clone)]
pub struct MoshSessionAdapter {
    session_id: String,
    client: MoshClient,
    ssh: crate::services::ssh::SshClient,
    realtime: WebSocketService,
    reconnect_policy: ReconnectPolicy,
}

impl MoshSessionAdapter {
    #[must_use]
    pub fn new(
        session_id: String,
        client: MoshClient,
        ssh: crate::services::ssh::SshClient,
        realtime: WebSocketService,
        reconnect_policy: ReconnectPolicy,
    ) -> Self {
        Self {
            session_id,
            client,
            ssh,
            realtime,
            reconnect_policy,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for MoshSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.realtime.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        reconnect_with_policy(self.reconnect_policy, || async {
            self.client
                .reconnect(&self.session_id, &self.ssh)
                .await
                .map(|_| ())
        })
        .await
    }
}

#[async_trait]
impl TerminalSessionPort for MoshSessionAdapter {
    async fn write(&self, data: &str) -> Result<()> {
        self.client.write(&self.session_id, data)
    }

    async fn resize(&self, rows: u16, cols: u16) -> Result<()> {
        self.client.resize(&self.session_id, rows, cols)
    }

    async fn health(&self) -> Result<bool> {
        self.client.check_connection(&self.session_id)
    }

    async fn snapshot(&self) -> Result<TerminalEventSnapshot> {
        Ok(self.realtime.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct TelnetSessionAdapter {
    session_id: String,
    client: TelnetClient,
    realtime: WebSocketService,
    reconnect_policy: ReconnectPolicy,
}

impl TelnetSessionAdapter {
    #[must_use]
    pub fn new(
        session_id: String,
        client: TelnetClient,
        realtime: WebSocketService,
        reconnect_policy: ReconnectPolicy,
    ) -> Self {
        Self {
            session_id,
            client,
            realtime,
            reconnect_policy,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for TelnetSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.realtime.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        reconnect_with_policy(self.reconnect_policy, || async {
            self.client.reconnect(&self.session_id).await.map(|_| ())
        })
        .await
    }
}

#[async_trait]
impl TerminalSessionPort for TelnetSessionAdapter {
    async fn write(&self, data: &str) -> Result<()> {
        self.client.write(&self.session_id, data)
    }

    async fn resize(&self, rows: u16, cols: u16) -> Result<()> {
        self.client.resize(&self.session_id, rows, cols)
    }

    async fn health(&self) -> Result<bool> {
        self.client.check_connection(&self.session_id)
    }

    async fn snapshot(&self) -> Result<TerminalEventSnapshot> {
        Ok(self.realtime.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct RloginSessionAdapter {
    session_id: String,
    client: RloginClient,
    realtime: WebSocketService,
    reconnect_policy: ReconnectPolicy,
}

impl RloginSessionAdapter {
    #[must_use]
    pub fn new(
        session_id: String,
        client: RloginClient,
        realtime: WebSocketService,
        reconnect_policy: ReconnectPolicy,
    ) -> Self {
        Self {
            session_id,
            client,
            realtime,
            reconnect_policy,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for RloginSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.realtime.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        reconnect_with_policy(self.reconnect_policy, || async {
            self.client.reconnect(&self.session_id).await.map(|_| ())
        })
        .await
    }
}

#[async_trait]
impl TerminalSessionPort for RloginSessionAdapter {
    async fn write(&self, data: &str) -> Result<()> {
        self.client.write(&self.session_id, data)
    }

    async fn resize(&self, rows: u16, cols: u16) -> Result<()> {
        self.client.resize(&self.session_id, rows, cols)
    }

    async fn health(&self) -> Result<bool> {
        self.client.check_connection(&self.session_id)
    }

    async fn snapshot(&self) -> Result<TerminalEventSnapshot> {
        Ok(self.realtime.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct SerialSessionAdapter {
    session_id: String,
    client: SerialClient,
    realtime: WebSocketService,
    reconnect_policy: ReconnectPolicy,
}

impl SerialSessionAdapter {
    #[must_use]
    pub fn new(
        session_id: String,
        client: SerialClient,
        realtime: WebSocketService,
        reconnect_policy: ReconnectPolicy,
    ) -> Self {
        Self {
            session_id,
            client,
            realtime,
            reconnect_policy,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for SerialSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.realtime.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        reconnect_with_policy(self.reconnect_policy, || async {
            self.client.reconnect(&self.session_id).await.map(|_| ())
        })
        .await
    }
}

#[async_trait]
impl TerminalSessionPort for SerialSessionAdapter {
    async fn write(&self, data: &str) -> Result<()> {
        self.client.write(&self.session_id, data)
    }

    async fn resize(&self, _rows: u16, _cols: u16) -> Result<()> {
        Ok(())
    }

    async fn health(&self) -> Result<bool> {
        self.client.check_connection(&self.session_id)
    }

    async fn snapshot(&self) -> Result<TerminalEventSnapshot> {
        Ok(self.realtime.snapshot_buffer(&self.session_id))
    }
}
