use std::sync::Arc;

use dashmap::DashMap;
use tokio::sync::Semaphore;

use crate::errors::{AppError, AppErrorKind, Result};
use crate::services::connections::ConnectionService;
use crate::types::{
    ConnectionProtocol, TransferTaskSnapshot, WorkspaceSessionCloseScope,
    WorkspaceSessionDescriptor, WorkspaceSessionHealth,
};

use super::{RemoteFileSystemApplicationService, RuntimeSessionsApplicationService};

const WORKSPACE_TRANSFER_CONCURRENCY: usize = 2;
const GLOBAL_TRANSFER_CONCURRENCY: usize = 6;
const TRANSFER_CIRCUIT_FAILURE_THRESHOLD: u32 = 3;
const TRANSFER_CIRCUIT_OPEN_MS: i64 = 60_000;

#[derive(Debug, Clone, Default)]
struct TransferCircuitState {
    failure_count: u32,
    open_until_ms: i64,
}

#[derive(Clone)]
pub struct WorkspaceSessionsApplicationService {
    connections: ConnectionService,
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
    sessions: Arc<DashMap<String, WorkspaceSessionDescriptor>>,
    workspace_transfer_limiters: Arc<DashMap<String, Arc<Semaphore>>>,
    global_transfer_limiter: Arc<Semaphore>,
    transfer_circuits: Arc<DashMap<String, TransferCircuitState>>,
}

impl WorkspaceSessionsApplicationService {
    #[must_use]
    pub fn new(
        connections: ConnectionService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
    ) -> Self {
        Self {
            connections,
            runtime_sessions,
            remote_fs,
            sessions: Arc::new(DashMap::new()),
            workspace_transfer_limiters: Arc::new(DashMap::new()),
            global_transfer_limiter: Arc::new(Semaphore::new(GLOBAL_TRANSFER_CONCURRENCY)),
            transfer_circuits: Arc::new(DashMap::new()),
        }
    }

    pub async fn open(
        &self,
        connection_id: &str,
        password_override: Option<&str>,
    ) -> Result<WorkspaceSessionDescriptor> {
        let config = self.connections.get_runtime_config(connection_id)?;
        if !matches!(
            config.protocol,
            ConnectionProtocol::Ssh
                | ConnectionProtocol::Mosh
                | ConnectionProtocol::Telnet
                | ConnectionProtocol::Rlogin
                | ConnectionProtocol::Serial
        ) {
            return Err(AppError::Other(format!(
                "workspace_sessions_open only supports terminal protocols currently: {:?}",
                config.protocol
            )));
        }
        let transfer_applicable = matches!(config.protocol, ConnectionProtocol::Ssh);

        let terminal = self
            .runtime_sessions
            .open_connection_with_options(connection_id, true, password_override)
            .await?;
        let transfer = if transfer_applicable {
            match self
                .runtime_sessions
                .open_connection_with_options(connection_id, false, password_override)
                .await
            {
                Ok(descriptor) => Some(descriptor),
                Err(error) => {
                    let _ = self.runtime_sessions.close(&terminal.session_id).await;
                    return Err(error);
                }
            }
        } else {
            None
        };

        let descriptor = WorkspaceSessionDescriptor {
            workspace_session_id: crate::utils::generate_id(),
            connection_id: connection_id.to_string(),
            terminal_session_id: Some(terminal.session_id),
            transfer_session_id: transfer.map(|descriptor| descriptor.session_id),
            health: WorkspaceSessionHealth::connected_with_transfer(transfer_applicable),
        };

        if transfer_applicable {
            self.workspace_transfer_limiters.insert(
                descriptor.workspace_session_id.clone(),
                Arc::new(Semaphore::new(WORKSPACE_TRANSFER_CONCURRENCY)),
            );
            self.transfer_circuits.insert(
                descriptor.workspace_session_id.clone(),
                TransferCircuitState::default(),
            );
        }
        self.sessions
            .insert(descriptor.workspace_session_id.clone(), descriptor.clone());
        Ok(descriptor)
    }

    pub async fn close(
        &self,
        workspace_session_id: &str,
        scope: WorkspaceSessionCloseScope,
    ) -> Result<()> {
        let mut entry = self
            .sessions
            .get(workspace_session_id)
            .map(|item| item.value().clone())
            .ok_or_else(|| {
                AppError::Other(format!(
                    "Workspace session not found: {workspace_session_id}"
                ))
            })?;

        if matches!(
            scope,
            WorkspaceSessionCloseScope::All | WorkspaceSessionCloseScope::Terminal
        ) {
            if let Some(terminal_session_id) = entry.terminal_session_id.clone() {
                self.close_runtime_session_if_exists(&terminal_session_id)
                    .await?;
                entry.terminal_session_id = None;
            }
        }

        if matches!(
            scope,
            WorkspaceSessionCloseScope::All | WorkspaceSessionCloseScope::Transfer
        ) {
            if let Some(transfer_session_id) = entry.transfer_session_id.clone() {
                self.close_runtime_session_if_exists(&transfer_session_id)
                    .await?;
                entry.transfer_session_id = None;
            }
        }

        let transfer_applicable = self.transfer_applicable_for_connection(&entry.connection_id);
        entry.health = WorkspaceSessionHealth::from_state(
            entry.terminal_session_id.is_some(),
            entry.transfer_session_id.is_some(),
            transfer_applicable,
        );

        if should_remove_workspace_session(scope, &entry) {
            self.sessions.remove(workspace_session_id);
            self.workspace_transfer_limiters
                .remove(workspace_session_id);
            self.transfer_circuits.remove(workspace_session_id);
        } else {
            self.sessions
                .insert(workspace_session_id.to_string(), entry);
        }

        Ok(())
    }

    pub async fn close_workspace(&self, workspace_session_id: &str) -> Result<()> {
        self.close(workspace_session_id, WorkspaceSessionCloseScope::All)
            .await
    }

    pub async fn disconnect_terminal(&self, workspace_session_id: &str) -> Result<()> {
        self.close(workspace_session_id, WorkspaceSessionCloseScope::Terminal)
            .await
    }

    pub async fn reopen_terminal(
        &self,
        workspace_session_id: &str,
        password_override: Option<&str>,
    ) -> Result<WorkspaceSessionDescriptor> {
        let mut entry = self
            .sessions
            .get(workspace_session_id)
            .map(|item| item.value().clone())
            .ok_or_else(|| {
                AppError::Other(format!(
                    "Workspace session not found: {workspace_session_id}"
                ))
            })?;

        if let Some(terminal_session_id) = entry.terminal_session_id.clone() {
            self.close_runtime_session_if_exists(&terminal_session_id)
                .await?;
        }

        let terminal = self
            .runtime_sessions
            .open_connection_with_options(&entry.connection_id, false, password_override)
            .await?;
        entry.terminal_session_id = Some(terminal.session_id);
        let transfer_applicable = self.transfer_applicable_for_connection(&entry.connection_id);
        entry.health = WorkspaceSessionHealth::from_state(
            entry.terminal_session_id.is_some(),
            entry.transfer_session_id.is_some(),
            transfer_applicable,
        );
        self.sessions
            .insert(workspace_session_id.to_string(), entry.clone());
        Ok(entry)
    }

    pub fn list_transfers(&self, transfer_session_id: &str) -> Result<Vec<TransferTaskSnapshot>> {
        self.remote_fs_session_exists(transfer_session_id)?;
        crate::db::query_list(
            "SELECT task_id, session_id, direction, path, status, progress, transferred, total, error, created_at, updated_at
             FROM transfer_task_state
             WHERE session_id = ?1
             ORDER BY updated_at DESC",
            rusqlite::params![transfer_session_id],
            |row| {
                Ok(TransferTaskSnapshot {
                    task_id: row.get(0)?,
                    session_id: row.get(1)?,
                    direction: row.get(2)?,
                    path: row.get(3)?,
                    status: row.get(4)?,
                    progress: row.get(5)?,
                    transferred: row.get(6)?,
                    total: row.get(7)?,
                    error: row.get(8)?,
                    created_at: row.get(9)?,
                    updated_at: row.get(10)?,
                })
            },
        )
    }

    pub async fn upload(
        &self,
        transfer_session_id: &str,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        self.with_transfer_limits(transfer_session_id, |service| async move {
            service
                .remote_fs
                .upload(transfer_session_id, local_path, remote_path, task_id)
                .await
        })
        .await
    }

    pub async fn download(
        &self,
        transfer_session_id: &str,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        self.with_transfer_limits(transfer_session_id, |service| async move {
            service
                .remote_fs
                .download(transfer_session_id, remote_path, local_path, task_id)
                .await
        })
        .await
    }

    pub async fn cancel_transfer(&self, transfer_session_id: &str, task_id: &str) -> Result<bool> {
        self.remote_fs
            .cancel_transfer(transfer_session_id, task_id)
            .await
    }

    pub async fn upload_entries(
        &self,
        transfer_session_id: &str,
        local_paths: &[String],
        remote_target_dir: &str,
    ) -> Result<()> {
        let transfer_session_id = transfer_session_id.to_string();
        let closure_transfer_session_id = transfer_session_id.clone();
        let local_paths = local_paths.to_vec();
        let remote_target_dir = remote_target_dir.to_string();
        self.with_transfer_limits(&transfer_session_id, move |service| {
            let transfer_session_id = closure_transfer_session_id.clone();
            async move {
                service
                    .remote_fs
                    .upload_entries(&transfer_session_id, &local_paths, &remote_target_dir)
                    .await
            }
        })
        .await
    }

    pub async fn download_entries(
        &self,
        transfer_session_id: &str,
        remote_paths: &[String],
        local_target_dir: &str,
        task_id_prefix: Option<&str>,
    ) -> Result<()> {
        let transfer_session_id = transfer_session_id.to_string();
        let closure_transfer_session_id = transfer_session_id.clone();
        let remote_paths = remote_paths.to_vec();
        let local_target_dir = local_target_dir.to_string();
        let task_id_prefix = task_id_prefix.map(ToString::to_string);
        self.with_transfer_limits(&transfer_session_id, move |service| {
            let transfer_session_id = closure_transfer_session_id.clone();
            async move {
                service
                    .remote_fs
                    .download_entries(
                        &transfer_session_id,
                        &remote_paths,
                        &local_target_dir,
                        task_id_prefix.as_deref(),
                    )
                    .await
            }
        })
        .await
    }

    async fn with_transfer_limits<F, Fut, T>(
        &self,
        transfer_session_id: &str,
        operation: F,
    ) -> Result<T>
    where
        F: FnOnce(Self) -> Fut,
        Fut: std::future::Future<Output = Result<T>>,
    {
        let workspace_session_id =
            self.find_workspace_session_id_by_transfer_session(transfer_session_id)?;
        self.ensure_transfer_circuit_allows(&workspace_session_id)?;
        let workspace_limiter = self
            .workspace_transfer_limiters
            .get(&workspace_session_id)
            .map(|entry| entry.value().clone())
            .unwrap_or_else(|| Arc::new(Semaphore::new(WORKSPACE_TRANSFER_CONCURRENCY)));

        let _global_permit = self
            .global_transfer_limiter
            .clone()
            .acquire_owned()
            .await
            .map_err(|error| {
                AppError::Transfer(format!("Acquire global transfer permit failed - {error}"))
            })?;
        let _workspace_permit =
            workspace_limiter
                .clone()
                .acquire_owned()
                .await
                .map_err(|error| {
                    AppError::Transfer(format!(
                        "Acquire workspace transfer permit failed - {error}"
                    ))
                })?;

        let result = operation(self.clone()).await;
        self.note_transfer_result(&workspace_session_id, result.is_ok());
        result
    }

    fn find_workspace_session_id_by_transfer_session(
        &self,
        transfer_session_id: &str,
    ) -> Result<String> {
        self.sessions
            .iter()
            .find_map(|entry| {
                (entry
                    .value()
                    .transfer_session_id
                    .as_deref()
                    .is_some_and(|id| id == transfer_session_id))
                .then_some(entry.key().clone())
            })
            .ok_or_else(|| {
                AppError::Other(format!(
                    "Transfer session is not bound to workspace session: {transfer_session_id}"
                ))
            })
    }

    fn ensure_transfer_circuit_allows(&self, workspace_session_id: &str) -> Result<()> {
        let now = crate::utils::unix_timestamp_ms() as i64;
        if let Some(state) = self.transfer_circuits.get(workspace_session_id) {
            if transfer_circuit_is_open(state.value(), now) {
                return Err(AppError::Transfer(format!(
                    "Transfer circuit is open for workspace session {workspace_session_id}"
                )));
            }
        }
        Ok(())
    }

    fn note_transfer_result(&self, workspace_session_id: &str, succeeded: bool) {
        let now = crate::utils::unix_timestamp_ms() as i64;
        let state = self
            .transfer_circuits
            .get(workspace_session_id)
            .map(|entry| entry.value().clone())
            .unwrap_or_default();
        let state = advance_transfer_circuit_state(state, succeeded, now);
        self.transfer_circuits
            .insert(workspace_session_id.to_string(), state);
    }

    async fn close_runtime_session_if_exists(&self, session_id: &str) -> Result<()> {
        match self.runtime_sessions.close(session_id).await {
            Ok(()) => Ok(()),
            Err(error) => match error.kind() {
                AppErrorKind::RuntimeSessionNotFound { .. } => Ok(()),
                _ => Err(error),
            },
        }
    }

    fn remote_fs_session_exists(&self, transfer_session_id: &str) -> Result<()> {
        let _ = self
            .runtime_sessions
            .get(transfer_session_id)
            .map_err(|_| {
                AppError::Other(format!("Transfer session not found: {transfer_session_id}"))
            })?;
        Ok(())
    }

    fn transfer_applicable_for_connection(&self, connection_id: &str) -> bool {
        self.connections
            .get_runtime_config(connection_id)
            .map(|config| matches!(config.protocol, ConnectionProtocol::Ssh))
            .unwrap_or(false)
    }
}

fn transfer_circuit_is_open(state: &TransferCircuitState, now_ms: i64) -> bool {
    state.open_until_ms > now_ms
}

fn advance_transfer_circuit_state(
    mut state: TransferCircuitState,
    succeeded: bool,
    now_ms: i64,
) -> TransferCircuitState {
    if succeeded {
        state.failure_count = 0;
        state.open_until_ms = 0;
        return state;
    }

    state.failure_count += 1;
    if state.failure_count >= TRANSFER_CIRCUIT_FAILURE_THRESHOLD {
        state.failure_count = 0;
        state.open_until_ms = now_ms + TRANSFER_CIRCUIT_OPEN_MS;
    }
    state
}

fn should_remove_workspace_session(
    scope: WorkspaceSessionCloseScope,
    entry: &WorkspaceSessionDescriptor,
) -> bool {
    matches!(scope, WorkspaceSessionCloseScope::All)
        || (entry.terminal_session_id.is_none() && entry.transfer_session_id.is_none())
}

#[cfg(test)]
mod tests {
    use super::{
        advance_transfer_circuit_state, should_remove_workspace_session, transfer_circuit_is_open,
        TransferCircuitState, TRANSFER_CIRCUIT_OPEN_MS,
    };
    use crate::types::{
        WorkspaceSessionCloseScope, WorkspaceSessionDescriptor, WorkspaceSessionHealth,
    };

    fn descriptor(terminal: Option<&str>, transfer: Option<&str>) -> WorkspaceSessionDescriptor {
        WorkspaceSessionDescriptor {
            workspace_session_id: "ws-1".to_string(),
            connection_id: "conn-1".to_string(),
            terminal_session_id: terminal.map(ToString::to_string),
            transfer_session_id: transfer.map(ToString::to_string),
            health: WorkspaceSessionHealth::from_state(
                terminal.is_some(),
                transfer.is_some(),
                true,
            ),
        }
    }

    #[test]
    fn close_all_always_removes_workspace_session() {
        let entry = descriptor(Some("term-1"), Some("xfer-1"));
        assert!(should_remove_workspace_session(
            WorkspaceSessionCloseScope::All,
            &entry
        ));
    }

    #[test]
    fn disconnect_terminal_keeps_workspace_when_transfer_remains() {
        let entry = descriptor(None, Some("xfer-1"));
        assert!(!should_remove_workspace_session(
            WorkspaceSessionCloseScope::Terminal,
            &entry
        ));
    }

    #[test]
    fn disconnect_terminal_removes_workspace_when_all_sessions_closed() {
        let entry = descriptor(None, None);
        assert!(should_remove_workspace_session(
            WorkspaceSessionCloseScope::Terminal,
            &entry
        ));
    }

    #[test]
    fn close_transfer_keeps_workspace_when_terminal_remains() {
        let entry = descriptor(Some("term-1"), None);
        assert!(!should_remove_workspace_session(
            WorkspaceSessionCloseScope::Transfer,
            &entry
        ));
    }

    #[test]
    fn close_transfer_removes_workspace_when_all_sessions_closed() {
        let entry = descriptor(None, None);
        assert!(should_remove_workspace_session(
            WorkspaceSessionCloseScope::Transfer,
            &entry
        ));
    }

    #[test]
    fn transfer_circuit_opens_after_threshold_failures() {
        let now = 1_000_i64;
        let state0 = TransferCircuitState::default();
        let state1 = advance_transfer_circuit_state(state0, false, now);
        let state2 = advance_transfer_circuit_state(state1, false, now);
        let state3 = advance_transfer_circuit_state(state2, false, now);

        assert_eq!(state3.failure_count, 0);
        assert_eq!(state3.open_until_ms, now + TRANSFER_CIRCUIT_OPEN_MS);
        assert!(transfer_circuit_is_open(&state3, now));
    }

    #[test]
    fn transfer_circuit_resets_after_success() {
        let open_state = TransferCircuitState {
            failure_count: 0,
            open_until_ms: 5_000,
        };
        let reset_state = advance_transfer_circuit_state(open_state, true, 2_000);

        assert_eq!(reset_state.failure_count, 0);
        assert_eq!(reset_state.open_until_ms, 0);
        assert!(!transfer_circuit_is_open(&reset_state, 2_000));
    }

    #[test]
    fn transfer_circuit_boundary_at_open_until_is_closed() {
        let state = TransferCircuitState {
            failure_count: 0,
            open_until_ms: 7_000,
        };
        assert!(transfer_circuit_is_open(&state, 6_999));
        assert!(!transfer_circuit_is_open(&state, 7_000));
    }
}
