use std::sync::Arc;

use async_trait::async_trait;
use russh_sftp::client::SftpSession;

use crate::errors::Result;
use crate::protocols::shared::sftp::{SftpProvider, TransferQueue};

use super::client::SshClient;

#[async_trait]
impl SftpProvider for SshClient {
    async fn get_or_create_sftp(&self, session_id: &str) -> Result<Arc<SftpSession>> {
        SshClient::get_or_create_sftp(self, session_id).await
    }

    async fn invalidate_sftp(&self, session_id: &str) {
        SshClient::invalidate_sftp(self, session_id).await;
    }

    fn transfer_queue(&self) -> &TransferQueue {
        &self.transfer_queue
    }
}
