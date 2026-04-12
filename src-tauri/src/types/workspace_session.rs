use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSessionHealth {
    pub terminal: String,
    pub transfer: String,
    pub overall: String,
}

impl WorkspaceSessionHealth {
    #[must_use]
    pub fn connected() -> Self {
        Self::connected_with_transfer(true)
    }

    #[must_use]
    pub fn connected_with_transfer(transfer_applicable: bool) -> Self {
        Self {
            terminal: "connected".to_string(),
            transfer: if transfer_applicable {
                "connected".to_string()
            } else {
                "notApplicable".to_string()
            },
            overall: "healthy".to_string(),
        }
    }

    #[must_use]
    pub fn from_state(
        terminal_connected: bool,
        transfer_connected: bool,
        transfer_applicable: bool,
    ) -> Self {
        let terminal = if terminal_connected {
            "connected"
        } else {
            "disconnected"
        };
        let transfer = if transfer_applicable {
            if transfer_connected {
                "connected"
            } else {
                "disconnected"
            }
        } else {
            "notApplicable"
        };
        let overall = if transfer_applicable {
            if terminal_connected && transfer_connected {
                "healthy"
            } else if terminal_connected || transfer_connected {
                "degraded"
            } else {
                "closed"
            }
        } else if terminal_connected {
            "healthy"
        } else {
            "closed"
        };
        Self {
            terminal: terminal.to_string(),
            transfer: transfer.to_string(),
            overall: overall.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSessionDescriptor {
    pub workspace_session_id: String,
    pub connection_id: String,
    pub terminal_session_id: Option<String>,
    pub transfer_session_id: Option<String>,
    pub health: WorkspaceSessionHealth,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceSessionCloseScope {
    All,
    Terminal,
    Transfer,
}

impl Default for WorkspaceSessionCloseScope {
    fn default() -> Self {
        Self::All
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferTaskSnapshot {
    pub task_id: String,
    pub session_id: String,
    pub direction: String,
    pub path: String,
    pub status: String,
    pub progress: i64,
    pub transferred: i64,
    pub total: i64,
    pub error: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[cfg(test)]
mod tests {
    use super::WorkspaceSessionHealth;

    #[test]
    fn health_non_ssh_connected_is_healthy_with_not_applicable_transfer() {
        let health = WorkspaceSessionHealth::connected_with_transfer(false);
        assert_eq!(health.terminal, "connected");
        assert_eq!(health.transfer, "notApplicable");
        assert_eq!(health.overall, "healthy");
    }

    #[test]
    fn health_non_ssh_terminal_closed_reports_closed() {
        let health = WorkspaceSessionHealth::from_state(false, false, false);
        assert_eq!(health.terminal, "disconnected");
        assert_eq!(health.transfer, "notApplicable");
        assert_eq!(health.overall, "closed");
    }

    #[test]
    fn health_ssh_single_session_connected_reports_degraded() {
        let health = WorkspaceSessionHealth::from_state(true, false, true);
        assert_eq!(health.terminal, "connected");
        assert_eq!(health.transfer, "disconnected");
        assert_eq!(health.overall, "degraded");
    }
}
