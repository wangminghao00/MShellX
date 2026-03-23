use std::sync::Arc;

use async_trait::async_trait;

use crate::core::runtime_session::{
    DesktopSecurityPort, DesktopSessionPort, EphemeralExecRequest, EphemeralRemoteExecPort,
    EphemeralRemoteExecSession, PortForwardPort, PortForwardRequest, RemoteExecPort,
    RemoteExecResult, RemoteFileSystemPort, RuntimeSessionControlPort, TerminalSessionPort,
};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;
use crate::infrastructure::runtime_events::RuntimeEventService;
use crate::protocols::shared::desktop::{
    DesktopBandwidthMode, DesktopControlChannel, DesktopFrameChannel, DesktopPerformanceProfile,
    DesktopSessionSnapshot,
};
use crate::services::serial::SerialClient;
use crate::services::ssh::{
    PortForwardInfo, SftpFileInfo, SshClient, SshConnectionOptions, TransferTaskStatus,
};
use crate::services::{
    MoshClient, RdpClient, RloginClient, TelnetClient, VncClient, VncCustomCaCertificateRecord,
    VncTrustApprovalRecord,
};

#[derive(Clone)]
pub struct SshSessionAdapter {
    session_id: String,
    client: SshClient,
    runtime_events: RuntimeEventService,
}

impl SshSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: SshClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for SshSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id).await;
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        self.client.reconnect(&self.session_id).await.map(|_| ())
    }
}

#[async_trait]
impl TerminalSessionPort for SshSessionAdapter {
    async fn write(&self, data: &str) -> Result<()> {
        self.client.write(&self.session_id, data).await
    }

    async fn resize(&self, rows: u16, cols: u16) -> Result<()> {
        self.client.resize(&self.session_id, rows, cols).await
    }

    async fn health(&self) -> Result<bool> {
        self.client.check_connection(&self.session_id).await
    }

    async fn snapshot(&self) -> Result<TerminalEventSnapshot> {
        self.client.get_shell_event_snapshot(&self.session_id).await
    }
}

#[async_trait]
impl RemoteExecPort for SshSessionAdapter {
    async fn exec_with_status(&self, command: &str) -> Result<RemoteExecResult> {
        self.client
            .exec_with_status(&self.session_id, command)
            .await
    }
}

#[async_trait]
impl RemoteFileSystemPort for SshSessionAdapter {
    async fn list_dir(&self, path: &str) -> Result<Vec<SftpFileInfo>> {
        self.client.sftp_list_dir(&self.session_id, path).await
    }

    async fn stat(&self, path: &str) -> Result<SftpFileInfo> {
        self.client.sftp_stat(&self.session_id, path).await
    }

    async fn create_dir(&self, path: &str) -> Result<()> {
        self.client.sftp_create_dir(&self.session_id, path).await
    }

    async fn delete(&self, path: &str, is_dir: bool) -> Result<()> {
        self.client
            .sftp_delete(&self.session_id, path, is_dir)
            .await
    }

    async fn rename(&self, old_path: &str, new_path: &str) -> Result<()> {
        self.client
            .sftp_rename(&self.session_id, old_path, new_path)
            .await
    }

    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        self.client
            .sftp_upload(
                &self.session_id,
                local_path,
                remote_path,
                task_id,
                self.runtime_events.app_handle()?,
            )
            .await
    }

    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        task_id: Option<&str>,
    ) -> Result<()> {
        self.client
            .sftp_download(
                &self.session_id,
                remote_path,
                local_path,
                task_id,
                self.runtime_events.app_handle()?,
            )
            .await
    }

    fn list_transfer_tasks(&self) -> Result<Vec<TransferTaskStatus>> {
        Ok(self.client.list_transfer_tasks())
    }

    fn clear_finished_transfers(&self) -> Result<usize> {
        Ok(self.client.clear_finished_transfers())
    }
}

#[async_trait]
impl PortForwardPort for SshSessionAdapter {
    async fn start_local(&self, request: PortForwardRequest) -> Result<PortForwardInfo> {
        self.client
            .start_local_forward(
                &self.session_id,
                &request.local_host,
                request.local_port,
                &request.remote_host,
                request.remote_port,
            )
            .await
    }

    async fn start_remote(&self, request: PortForwardRequest) -> Result<PortForwardInfo> {
        self.client
            .start_remote_forward(
                &self.session_id,
                &request.remote_host,
                request.remote_port,
                &request.local_host,
                request.local_port,
            )
            .await
    }

    async fn stop(&self, forward_id: &str) -> Result<()> {
        self.client.stop_forward(forward_id).await
    }

    async fn list(&self) -> Result<Vec<PortForwardInfo>> {
        Ok(self.client.list_forwards())
    }
}

#[derive(Clone)]
pub struct MoshSessionAdapter {
    session_id: String,
    client: MoshClient,
    ssh: SshClient,
    runtime_events: RuntimeEventService,
}

impl MoshSessionAdapter {
    #[must_use]
    pub fn new(
        session_id: String,
        client: MoshClient,
        ssh: SshClient,
        runtime_events: RuntimeEventService,
    ) -> Self {
        Self {
            session_id,
            client,
            ssh,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for MoshSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        self.client
            .reconnect(&self.session_id, &self.ssh)
            .await
            .map(|_| ())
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
        Ok(self.runtime_events.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct TelnetSessionAdapter {
    session_id: String,
    client: TelnetClient,
    runtime_events: RuntimeEventService,
}

impl TelnetSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: TelnetClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for TelnetSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        self.client.reconnect(&self.session_id).await.map(|_| ())
    }
}

#[async_trait]
impl TerminalSessionPort for TelnetSessionAdapter {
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
        Ok(self.runtime_events.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct RloginSessionAdapter {
    session_id: String,
    client: RloginClient,
    runtime_events: RuntimeEventService,
}

impl RloginSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: RloginClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for RloginSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        self.client.reconnect(&self.session_id).await.map(|_| ())
    }
}

#[async_trait]
impl TerminalSessionPort for RloginSessionAdapter {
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
        Ok(self.runtime_events.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct SerialSessionAdapter {
    session_id: String,
    client: SerialClient,
    runtime_events: RuntimeEventService,
}

impl SerialSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: SerialClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for SerialSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id);
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }

    async fn reconnect(&self) -> Result<()> {
        self.client.reconnect(&self.session_id).await.map(|_| ())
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
        Ok(self.runtime_events.snapshot_buffer(&self.session_id))
    }
}

#[derive(Clone)]
pub struct RdpSessionAdapter {
    session_id: String,
    client: RdpClient,
    runtime_events: RuntimeEventService,
}

impl RdpSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: RdpClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for RdpSessionAdapter {
    async fn close(&self) -> Result<()> {
        self.client
            .close_session(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }

    async fn reconnect(&self) -> Result<()> {
        self.client
            .reconnect(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }
}

#[async_trait]
impl DesktopSessionPort for RdpSessionAdapter {
    async fn attach_viewer(
        &self,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        self.client
            .attach_viewer(&self.session_id, control_channel, frame_channel)
            .await
    }

    async fn detach_viewer(&self) -> Result<()> {
        self.client.detach_viewer(&self.session_id).await
    }

    async fn send_pointer(&self, x: u16, y: u16, buttons: u8) -> Result<()> {
        self.client
            .send_pointer(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                x,
                y,
                buttons,
            )
            .await
    }

    async fn send_key(&self, key: &str, down: bool) -> Result<()> {
        self.client
            .send_key(&self.runtime_events.app_handle()?, &self.session_id, key, down)
            .await
    }

    async fn set_clipboard(&self, text: Option<String>) -> Result<()> {
        self.client
            .set_clipboard(&self.runtime_events.app_handle()?, &self.session_id, text)
            .await
    }

    async fn resize(&self, width: u16, height: u16) -> Result<()> {
        self.client
            .resize(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                width,
                height,
            )
            .await
    }

    async fn refresh(&self, _full: bool) -> Result<()> {
        self.client
            .refresh(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }

    async fn set_fullscreen(&self, fullscreen: bool) -> Result<()> {
        self.client
            .set_fullscreen(&self.runtime_events.app_handle()?, &self.session_id, fullscreen)
            .await
    }

    async fn set_display_paused(&self, paused: bool) -> Result<()> {
        self.client
            .set_display_paused(&self.runtime_events.app_handle()?, &self.session_id, paused)
            .await
    }

    async fn set_profile(&self, profile: DesktopPerformanceProfile) -> Result<()> {
        self.client.set_profile(&self.session_id, profile).await
    }

    async fn set_target_fps(&self, target_fps: u16) -> Result<()> {
        self.client
            .set_target_fps(&self.runtime_events.app_handle()?, &self.session_id, target_fps)
            .await
    }

    async fn configure_bandwidth(
        &self,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.client
            .configure_bandwidth(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                bandwidth_mode,
                bandwidth_limit_kib,
            )
            .await
    }

    async fn report_viewer_stats(&self, queue_depth: u32, dropped_frames: u64) -> Result<()> {
        self.client
            .report_viewer_stats(&self.session_id, queue_depth, dropped_frames)
            .await
    }

    async fn snapshot(&self) -> Result<DesktopSessionSnapshot> {
        self.client.get_session_snapshot(&self.session_id).await
    }
}

#[derive(Clone)]
pub struct VncSessionAdapter {
    session_id: String,
    client: VncClient,
    runtime_events: RuntimeEventService,
}

impl VncSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: VncClient, runtime_events: RuntimeEventService) -> Self {
        Self {
            session_id,
            client,
            runtime_events,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for VncSessionAdapter {
    async fn close(&self) -> Result<()> {
        self.client
            .close_session(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }

    async fn reconnect(&self) -> Result<()> {
        self.client
            .reconnect(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }
}

#[async_trait]
impl DesktopSessionPort for VncSessionAdapter {
    async fn attach_viewer(
        &self,
        control_channel: DesktopControlChannel,
        frame_channel: DesktopFrameChannel,
    ) -> Result<()> {
        self.client
            .attach_viewer(&self.session_id, control_channel, frame_channel)
            .await
    }

    async fn detach_viewer(&self) -> Result<()> {
        self.client.detach_viewer(&self.session_id).await
    }

    async fn send_pointer(&self, x: u16, y: u16, buttons: u8) -> Result<()> {
        self.client
            .send_pointer(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                x,
                y,
                buttons,
            )
            .await
    }

    async fn send_key(&self, key: &str, down: bool) -> Result<()> {
        self.client
            .send_key(&self.runtime_events.app_handle()?, &self.session_id, key, down)
            .await
    }

    async fn set_clipboard(&self, text: Option<String>) -> Result<()> {
        self.client
            .set_clipboard(&self.runtime_events.app_handle()?, &self.session_id, text)
            .await
    }

    async fn resize(&self, width: u16, height: u16) -> Result<()> {
        self.client
            .resize(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                width,
                height,
            )
            .await
    }

    async fn refresh(&self, full: bool) -> Result<()> {
        self.client
            .refresh(&self.runtime_events.app_handle()?, &self.session_id, full)
            .await
    }

    async fn set_fullscreen(&self, fullscreen: bool) -> Result<()> {
        self.client
            .set_fullscreen(&self.runtime_events.app_handle()?, &self.session_id, fullscreen)
            .await
    }

    async fn set_display_paused(&self, paused: bool) -> Result<()> {
        self.client
            .set_display_paused(&self.runtime_events.app_handle()?, &self.session_id, paused)
            .await
    }

    async fn set_profile(&self, profile: DesktopPerformanceProfile) -> Result<()> {
        self.client.set_profile(&self.session_id, profile).await
    }

    async fn set_target_fps(&self, target_fps: u16) -> Result<()> {
        self.client
            .set_target_fps(&self.runtime_events.app_handle()?, &self.session_id, target_fps)
            .await
    }

    async fn configure_bandwidth(
        &self,
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: u32,
    ) -> Result<()> {
        self.client
            .configure_bandwidth(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                bandwidth_mode,
                bandwidth_limit_kib,
            )
            .await
    }

    async fn report_viewer_stats(&self, queue_depth: u32, dropped_frames: u64) -> Result<()> {
        self.client
            .report_viewer_stats(&self.session_id, queue_depth, dropped_frames)
            .await
    }

    async fn snapshot(&self) -> Result<DesktopSessionSnapshot> {
        self.client.get_session_snapshot(&self.session_id).await
    }
}

#[async_trait]
impl DesktopSecurityPort for VncSessionAdapter {
    async fn approve_certificate(&self) -> Result<()> {
        self.client
            .approve_certificate(&self.runtime_events.app_handle()?, &self.session_id)
            .await
    }

    async fn list_certificates(&self) -> Result<Vec<VncTrustApprovalRecord>> {
        self.client
            .list_certificate_approvals(&self.session_id)
            .await
    }

    async fn revoke_certificate(&self, fingerprint_sha256: &str) -> Result<()> {
        self.client
            .revoke_certificate(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                fingerprint_sha256,
            )
            .await
    }

    async fn import_custom_ca(
        &self,
        display_name: &str,
        certificate_bytes: &[u8],
    ) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.client
            .import_custom_ca_certificate(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                display_name,
                certificate_bytes,
            )
            .await
    }

    async fn list_custom_cas(&self) -> Result<Vec<VncCustomCaCertificateRecord>> {
        self.client
            .list_custom_ca_certificates(&self.session_id)
            .await
    }

    async fn revoke_custom_ca(&self, fingerprint_sha256: &str) -> Result<()> {
        self.client
            .revoke_custom_ca_certificate(
                &self.runtime_events.app_handle()?,
                &self.session_id,
                fingerprint_sha256,
            )
            .await
    }
}

#[derive(Clone)]
pub struct SshEphemeralExecPort {
    client: SshClient,
    runtime_events: RuntimeEventService,
}

impl SshEphemeralExecPort {
    #[must_use]
    pub fn new(client: SshClient, runtime_events: RuntimeEventService) -> Self {
        Self { client, runtime_events }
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
            runtime_events: self.runtime_events.clone(),
        }))
    }
}

#[derive(Clone)]
struct SshEphemeralExecSession {
    session_id: String,
    client: SshClient,
    runtime_events: RuntimeEventService,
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
        self.runtime_events.clear_terminal_session(&self.session_id);
        result
    }
}



