use std::future::Future;
use std::sync::Arc;

use russh_sftp::client::SftpSession;

use crate::errors::{AppError, Result};

use super::provider::SftpProvider;

pub(super) async fn with_sftp_retry<P, T, F, Fut>(
    provider: &P,
    session_id: &str,
    operation: F,
) -> Result<T>
where
    P: SftpProvider + Sync,
    T: Send + 'static,
    F: Fn(Arc<SftpSession>) -> Fut,
    Fut: Future<Output = Result<T>>,
{
    for attempt in 0..2 {
        let sftp = provider.get_or_create_sftp(session_id).await?;
        let result = operation(sftp).await;

        match result {
            Ok(value) => return Ok(value),
            Err(error) if attempt == 0 && should_retry_sftp(&error) => {
                provider.invalidate_sftp(session_id).await;
            }
            Err(error) => return Err(error),
        }
    }

    Err(AppError::Ssh("SFTP operation failed after retry".into()))
}

pub(super) async fn with_transfer_retry<P, T, F, Fut>(
    provider: &P,
    session_id: &str,
    operation: F,
) -> Result<T>
where
    P: SftpProvider + Sync,
    T: Send + 'static,
    F: Fn(Arc<SftpSession>) -> Fut,
    Fut: Future<Output = Result<T>> + Send,
{
    for attempt in 0..2 {
        let sftp = provider.get_or_create_sftp(session_id).await?;
        let result = provider.transfer_queue().enqueue(operation(sftp)).await;

        match result {
            Ok(value) => return Ok(value),
            Err(error) if attempt == 0 && should_retry_sftp(&error) => {
                provider.invalidate_sftp(session_id).await;
            }
            Err(error) => return Err(error),
        }
    }

    Err(AppError::Ssh("SFTP transfer failed after retry".into()))
}

fn should_retry_sftp(error: &AppError) -> bool {
    let lowered = error.to_string().to_lowercase();
    lowered.contains("session closed")
        || lowered.contains("channel closed")
        || lowered.contains("broken pipe")
        || lowered.contains("unexpected eof")
        || lowered.contains("send error")
        || lowered.contains("timed out")
        || lowered.contains("recv none message")
}
