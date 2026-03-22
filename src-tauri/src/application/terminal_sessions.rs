use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;

use super::{RuntimeSessionsApplicationService, TerminalConnectRequest};

#[derive(Clone)]
pub struct TerminalSessionsApplicationService {
    runtime_sessions: RuntimeSessionsApplicationService,
}

impl TerminalSessionsApplicationService {
    #[must_use]
    pub fn new(runtime_sessions: RuntimeSessionsApplicationService) -> Self {
        Self { runtime_sessions }
    }

    pub async fn open(
        &self,
        request: TerminalConnectRequest,
    ) -> Result<crate::core::runtime_session::RuntimeSessionDescriptor> {
        self.runtime_sessions.open_terminal(request).await
    }

    pub async fn snapshot(&self, session_id: &str) -> Result<TerminalEventSnapshot> {
        self.runtime_sessions.terminal_snapshot(session_id).await
    }

    pub async fn write(&self, session_id: &str, data: &str) -> Result<()> {
        self.runtime_sessions.terminal_write(session_id, data).await
    }

    pub async fn resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        self.runtime_sessions
            .terminal_resize(session_id, rows, cols)
            .await
    }
}
