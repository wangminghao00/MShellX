use std::sync::Arc;

use async_trait::async_trait;
use russh_sftp::client::SftpSession;

use crate::errors::Result;

use super::queue::TransferQueue;

#[async_trait]
pub trait SftpProvider: Send + Sync {
    async fn get_or_create_sftp(&self, session_id: &str) -> Result<Arc<SftpSession>>;
    async fn invalidate_sftp(&self, session_id: &str);
    fn transfer_queue(&self) -> &TransferQueue;
}
