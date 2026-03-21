use std::sync::Arc;

use async_trait::async_trait;
use dashmap::DashMap;
use serde::{Deserialize, Serialize};

use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopFrameChannel, DesktopPerformanceProfile,
    DesktopProxyOptions, DesktopSessionSnapshot,
};
use crate::protocols::shared::sftp::{SftpFileInfo, TransferTaskStatus};
use crate::services::ssh::PortForwardInfo;
use crate::services::vnc::{VncCustomCaCertificateRecord, VncTrustApprovalRecord};
use crate::types::SshAuthMode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RuntimeSessionType {
    Ssh,
    Mosh,
    Telnet,
    Rlogin,
    Serial,
    Rdp,
    Vnc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RuntimeSessionCapability {
    TerminalIo,
    TerminalResize,
    RemoteExec,
    RemoteFs,
    PortForward,
    DesktopControl,
    DesktopSecurity,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSessionDescriptor {
    pub session_id: String,
    #[serde(rename = "type")]
    pub session_type: RuntimeSessionType,
    pub capabilities: Vec<RuntimeSessionCapability>,
    pub connection_id: Option<String>,
    pub host: Option<String>,
    pub port: Option<u16>,
    pub display_name: String,
}

#[derive(Debug, Clone)]
pub struct PortForwardRequest {
    pub local_host: String,
    pub local_port: u16,
    pub remote_host: String,
    pub remote_port: u16,
}

#[derive(Debug, Clone)]
pub struct EphemeralExecRequest {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub ssh_auth_mode: SshAuthMode,
    pub password: Option<String>,
    pub key_path: Option<String>,
    pub private_key: Option<String>,
    pub private_key_passphrase: Option<String>,
    pub keepalive_seconds: Option<u64>,
    pub initial_rows: Option<u16>,
    pub initial_cols: Option<u16>,
    pub proxy: Option<DesktopProxyOptions>,
    pub terminal_encoding: Option<String>,
    pub terminal_type: Option<String>,
    pub startup_command: Option<String>,
    pub ssh_strict_host_key: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteExecResult {
    pub stdout: String,
    pub stderr: String,
    pub combined: String,
    pub exit_code: Option<i32>,
    pub signal: Option<String>,
}

#[async_trait]
pub trait RuntimeSessionControlPort: Send + Sync {
    async fn close(&self) -> Result<()>;
    async fn reconnect(&self) -> Result<()>;
}

#[async_trait]
pub trait TerminalSessionPort: Send + Sync {
    async fn write(&self, data: &str) -> Result<()>;
    async fn resize(&self, rows: u16, cols: u16) -> Result<()>;
    async fn health(&self) -> Result<bool>;
    async fn snapshot(&self) -> Result<TerminalEventSnapshot>;
}

#[async_trait]
pub trait RemoteExecPort: Send + Sync {
    async fn exec_with_status(&self, command: &str) -> Result<RemoteExecResult>;
}

#[async_trait]
pub trait RemoteFileSystemPort: Send + Sync {
    async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>>;
    async fn stat(&self, path: &str) -> Result<SftpFileInfo>;
    async fn create_dir(&self, path: &str) -> Result<()>;
    async fn delete(&self, path: &str, is_dir: bool) -> Result<()>;
    async fn rename(&self, old_path: &str, new_path: &str) -> Result<()>;
    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()>;
    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()>;
    fn list_transfer_tasks(&self) -> Result<Vec<TransferTaskStatus>>;
    fn clear_finished_transfers(&self) -> Result<usize>;
}

#[async_trait]
pub trait PortForwardPort: Send + Sync {
    async fn start_local(&self, request: PortForwardRequest) -> Result<PortForwardInfo>;
    async fn start_remote(&self, request: PortForwardRequest) -> Result<PortForwardInfo>;
    async fn stop(&self, forward_id: &str) -> Result<()>;
    async fn list(&self) -> Result<Vec<PortForwardInfo>>;
}

#[async_trait]
pub trait DesktopSessionPort: Send + Sync {
    async fn attach_viewer(
        &self,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()>;
    async fn detach_viewer(&self) -> Result<()>;
    async fn send_pointer(&self, x: u16, y: u16, buttons: u8) -> Result<()>;
    async fn send_key(&self, key: &str, down: bool) -> Result<()>;
    async fn set_clipboard(&self, text: Option<String>) -> Result<()>;
    async fn resize(&self, width: u16, height: u16) -> Result<()>;
    async fn refresh(&self, full: bool) -> Result<()>;
    async fn set_fullscreen(&self, fullscreen: bool) -> Result<()>;
    async fn set_display_paused(&self, paused: bool) -> Result<()>;
    async fn set_profile(&self, profile: DesktopPerformanceProfile) -> Result<()>;
    async fn set_target_fps(&self, target_fps: u16) -> Result<()>;
    async fn configure_bandwidth(
        &self,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()>;
    async fn report_viewer_stats(&self, queue_depth: u32, dropped_frames: u64) -> Result<()>;
    async fn snapshot(&self) -> Result<DesktopSessionSnapshot>;
}

#[async_trait]
pub trait DesktopSecurityPort: Send + Sync {
    async fn approve_certificate(&self) -> Result<()>;
    async fn list_certificates(&self) -> Result<Vec<VncTrustApprovalRecord>>;
    async fn revoke_certificate(&self, fingerprint_sha256: &str) -> Result<()>;
    async fn import_custom_ca(
        &self,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>>;
    async fn list_custom_cas(&self) -> Result<Vec<VncCustomCaCertificateRecord>>;
    async fn revoke_custom_ca(&self, fingerprint_sha256: &str) -> Result<()>;
}

#[async_trait]
pub trait EphemeralRemoteExecSession: Send + Sync {
    async fn exec_with_status(&self, command: &str) -> Result<RemoteExecResult>;
    async fn close(&self) -> Result<()>;
}

#[async_trait]
pub trait EphemeralRemoteExecPort: Send + Sync {
    async fn open(
        &self,
        request: EphemeralExecRequest,
    ) -> Result<Arc<dyn EphemeralRemoteExecSession>>;
}

#[derive(Clone)]
pub struct RuntimeSessionRegistration {
    pub descriptor: RuntimeSessionDescriptor,
    pub control: Arc<dyn RuntimeSessionControlPort>,
    pub terminal: Option<Arc<dyn TerminalSessionPort>>,
    pub remote_exec: Option<Arc<dyn RemoteExecPort>>,
    pub remote_fs: Option<Arc<dyn RemoteFileSystemPort>>,
    pub port_forward: Option<Arc<dyn PortForwardPort>>,
    pub desktop: Option<Arc<dyn DesktopSessionPort>>,
    pub desktop_security: Option<Arc<dyn DesktopSecurityPort>>,
}

#[derive(Clone)]
struct RuntimeSessionRecord {
    descriptor: RuntimeSessionDescriptor,
    control: Arc<dyn RuntimeSessionControlPort>,
    terminal: Option<Arc<dyn TerminalSessionPort>>,
    remote_exec: Option<Arc<dyn RemoteExecPort>>,
    remote_fs: Option<Arc<dyn RemoteFileSystemPort>>,
    port_forward: Option<Arc<dyn PortForwardPort>>,
    desktop: Option<Arc<dyn DesktopSessionPort>>,
    desktop_security: Option<Arc<dyn DesktopSecurityPort>>,
}

#[derive(Clone, Default)]
pub struct RuntimeSessionRegistry {
    sessions: Arc<DashMap<String, Arc<RuntimeSessionRecord>>>,
}

impl RuntimeSessionRegistry {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register(&self, registration: RuntimeSessionRegistration) -> Result<()> {
        let session_id = registration.descriptor.session_id.clone();
        if self.sessions.contains_key(&session_id) {
            return Err(AppError::Other(format!(
                "Runtime session already registered: {session_id}"
            )));
        }

        self.sessions.insert(
            session_id,
            Arc::new(RuntimeSessionRecord {
                descriptor: registration.descriptor,
                control: registration.control,
                terminal: registration.terminal,
                remote_exec: registration.remote_exec,
                remote_fs: registration.remote_fs,
                port_forward: registration.port_forward,
                desktop: registration.desktop,
                desktop_security: registration.desktop_security,
            }),
        );
        Ok(())
    }

    pub fn list(&self) -> Vec<RuntimeSessionDescriptor> {
        self.sessions
            .iter()
            .map(|entry| entry.value().descriptor.clone())
            .collect()
    }

    pub fn get(&self, session_id: &str) -> Result<RuntimeSessionDescriptor> {
        Ok(self.record(session_id)?.descriptor.clone())
    }

    pub fn control(&self, session_id: &str) -> Result<Arc<dyn RuntimeSessionControlPort>> {
        Ok(self.record(session_id)?.control.clone())
    }

    pub fn terminal(&self, session_id: &str) -> Result<Arc<dyn TerminalSessionPort>> {
        self.record(session_id)?
            .terminal
            .clone()
            .ok_or_else(|| unsupported_capability(session_id, RuntimeSessionCapability::TerminalIo))
    }

    pub fn remote_exec(&self, session_id: &str) -> Result<Arc<dyn RemoteExecPort>> {
        self.record(session_id)?
            .remote_exec
            .clone()
            .ok_or_else(|| unsupported_capability(session_id, RuntimeSessionCapability::RemoteExec))
    }

    pub fn remote_fs(&self, session_id: &str) -> Result<Arc<dyn RemoteFileSystemPort>> {
        self.record(session_id)?
            .remote_fs
            .clone()
            .ok_or_else(|| unsupported_capability(session_id, RuntimeSessionCapability::RemoteFs))
    }

    pub fn port_forward(&self, session_id: &str) -> Result<Arc<dyn PortForwardPort>> {
        self.record(session_id)?
            .port_forward
            .clone()
            .ok_or_else(|| {
                unsupported_capability(session_id, RuntimeSessionCapability::PortForward)
            })
    }

    pub fn desktop(&self, session_id: &str) -> Result<Arc<dyn DesktopSessionPort>> {
        self.record(session_id)?.desktop.clone().ok_or_else(|| {
            unsupported_capability(session_id, RuntimeSessionCapability::DesktopControl)
        })
    }

    pub fn desktop_security(&self, session_id: &str) -> Result<Arc<dyn DesktopSecurityPort>> {
        self.record(session_id)?
            .desktop_security
            .clone()
            .ok_or_else(|| {
                unsupported_capability(session_id, RuntimeSessionCapability::DesktopSecurity)
            })
    }

    pub fn unregister(&self, session_id: &str) -> Result<()> {
        self.sessions
            .remove(session_id)
            .map(|_| ())
            .ok_or_else(|| AppError::RuntimeSessionNotFound(session_id.to_string()))
    }

    fn record(&self, session_id: &str) -> Result<Arc<RuntimeSessionRecord>> {
        self.sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::RuntimeSessionNotFound(session_id.to_string()))
    }
}

fn unsupported_capability(session_id: &str, capability: RuntimeSessionCapability) -> AppError {
    AppError::UnsupportedSessionCapability(session_id.to_string(), format!("{capability:?}"))
}
