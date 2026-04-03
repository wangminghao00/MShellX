use std::future::Future;
use std::sync::Arc;

use russh_sftp::client::SftpSession;
use tokio::time::{sleep, Duration};

use crate::errors::{AppError, Result};

use super::provider::SftpProvider;

const SFTP_OPERATION_RETRY_ATTEMPTS: usize = 3;
const SFTP_TRANSFER_RETRY_ATTEMPTS: usize = 4;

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
    for attempt in 0..SFTP_OPERATION_RETRY_ATTEMPTS {
        let sftp = provider.get_or_create_sftp(session_id).await?;
        let result = operation(sftp).await;

        match result {
            Ok(value) => return Ok(value),
            Err(error)
                if attempt + 1 < SFTP_OPERATION_RETRY_ATTEMPTS && should_retry_sftp(&error) =>
            {
                provider.invalidate_sftp(session_id).await;
                sleep(retry_backoff(attempt)).await;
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
    for attempt in 0..SFTP_TRANSFER_RETRY_ATTEMPTS {
        let sftp = provider.get_or_create_sftp(session_id).await?;
        let result = provider.transfer_queue().enqueue(operation(sftp)).await;

        match result {
            Ok(value) => return Ok(value),
            Err(error)
                if attempt + 1 < SFTP_TRANSFER_RETRY_ATTEMPTS && should_retry_sftp(&error) =>
            {
                provider.invalidate_sftp(session_id).await;
                sleep(retry_backoff(attempt)).await;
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
        || lowered.contains("connection reset")
        || lowered.contains("connection aborted")
        || lowered.contains("connection lost")
        || lowered.contains("connection terminated")
        || lowered.contains("broken pipe")
        || lowered.contains("unexpected eof")
        || lowered.contains("connection eof")
        || lowered.contains("transport read")
        || lowered.contains("disconnect")
        || lowered.contains("send error")
        || lowered.contains("timed out")
        || lowered.contains("recv none message")
}

fn retry_backoff(attempt: usize) -> Duration {
    Duration::from_millis(400 * (attempt as u64 + 1))
}

#[cfg(test)]
mod tests {
    use super::should_retry_sftp;
    use crate::errors::AppError;

    #[test]
    fn retryable_transfer_errors_include_connection_reset() {
        assert!(should_retry_sftp(&AppError::Ssh(
            "Read remote download chunk failed - Connection reset by peer".into(),
        )));
    }

    #[test]
    fn retryable_transfer_errors_exclude_permission_denied() {
        assert!(!should_retry_sftp(&AppError::Ssh(
            "Open remote download source failed - Permission denied".into(),
        )));
    }
}
