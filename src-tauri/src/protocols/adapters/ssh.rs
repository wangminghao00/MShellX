use async_trait::async_trait;

use crate::core::runtime_session::{
    PortForwardPort, PortForwardRequest, RemoteExecPort, RemoteExecResult, RemoteFileSystemPort,
    RuntimeSessionControlPort, TerminalSessionPort,
};
use crate::core::terminal::TerminalEventSnapshot;
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;
use crate::services::ssh::{
    PortForwardInfo, SftpFileInfo, SftpTextFile, SshClient, TransferTaskStatus,
};

#[derive(Clone)]
pub struct SshSessionAdapter {
    session_id: String,
    client: SshClient,
    realtime: WebSocketService,
}

impl SshSessionAdapter {
    #[must_use]
    pub fn new(session_id: String, client: SshClient, realtime: WebSocketService) -> Self {
        Self {
            session_id,
            client,
            realtime,
        }
    }
}

#[async_trait]
impl RuntimeSessionControlPort for SshSessionAdapter {
    async fn close(&self) -> Result<()> {
        let result = self.client.disconnect(&self.session_id).await;
        self.realtime.clear_terminal_session(&self.session_id);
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

    async fn create_file(&self, path: &str) -> Result<()> {
        self.client.sftp_create_file(&self.session_id, path).await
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

    async fn read_file(&self, path: &str) -> Result<SftpTextFile> {
        self.client.sftp_read_file(&self.session_id, path).await
    }

    async fn write_file(&self, path: &str, content: &str) -> Result<()> {
        self.client
            .sftp_write_file(&self.session_id, path, content)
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
                self.realtime.app_handle()?,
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
                self.realtime.app_handle()?,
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
