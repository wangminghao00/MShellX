use std::future::Future;
use std::sync::Arc;

use rand::Rng;
use russh_sftp::client::SftpSession;
use tokio::time::{sleep, Duration};

use crate::errors::{AppError, Result};
use crate::infrastructure::events::{publish_system_topic, SystemTopic};

use super::provider::SftpProvider;
use super::types::TransferRetryPayload;

const SFTP_OPERATION_RETRY_ATTEMPTS: usize = 3;
const SFTP_TRANSFER_RETRY_ATTEMPTS: usize = 8;
const SFTP_RETRY_BACKOFF_BASE_MS: u64 = 400;
const SFTP_RETRY_BACKOFF_MAX_MS: u64 = 30_000;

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
    task_id: &str,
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
                let delay = retry_backoff(attempt);
                publish_system_topic(
                    SystemTopic::TransferRetry,
                    TransferRetryPayload {
                        task_id: task_id.to_string(),
                        session_id: session_id.to_string(),
                        attempt: attempt + 1,
                        max_attempts: SFTP_TRANSFER_RETRY_ATTEMPTS,
                        delay_ms: delay.as_millis() as u64,
                        reason: error.to_string(),
                    },
                );
                provider.invalidate_sftp(session_id).await;
                sleep(delay).await;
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
    let exponent = u32::try_from(attempt).unwrap_or(0).min(12);
    let unclamped = SFTP_RETRY_BACKOFF_BASE_MS.saturating_mul(2_u64.saturating_pow(exponent));
    let capped = unclamped.min(SFTP_RETRY_BACKOFF_MAX_MS);
    let jitter = if capped <= 1 {
        0
    } else {
        rand::thread_rng().gen_range(0..(capped / 2).max(1))
    };
    Duration::from_millis(capped.saturating_add(jitter).min(SFTP_RETRY_BACKOFF_MAX_MS))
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
