use std::future::Future;

use tokio::time::sleep;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::build_retry_backoff;

#[derive(Debug, Clone, Copy)]
pub struct ReconnectPolicy {
    pub max_attempts: u16,
    pub backoff_base_ms: u64,
    pub backoff_max_ms: u64,
    pub jitter_ratio: f64,
}

impl Default for ReconnectPolicy {
    fn default() -> Self {
        Self {
            max_attempts: 1,
            backoff_base_ms: 500,
            backoff_max_ms: 5000,
            jitter_ratio: 0.15,
        }
    }
}

impl ReconnectPolicy {
    #[must_use]
    pub fn normalized(self) -> Self {
        Self {
            max_attempts: self.max_attempts.max(1),
            backoff_base_ms: self.backoff_base_ms.max(50),
            backoff_max_ms: self.backoff_max_ms.max(self.backoff_base_ms.max(50)),
            jitter_ratio: self.jitter_ratio.clamp(0.0, 1.0),
        }
    }
}

pub async fn reconnect_with_policy<F, Fut>(policy: ReconnectPolicy, mut reconnect: F) -> Result<()>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<()>>,
{
    let policy = policy.normalized();
    let backoff = build_retry_backoff(
        policy.max_attempts,
        policy.backoff_base_ms,
        policy.backoff_max_ms,
        policy.jitter_ratio,
    );

    let mut last_error: Option<AppError> = None;
    for (attempt_index, delay) in backoff.iter().enumerate() {
        match reconnect().await {
            Ok(()) => return Ok(()),
            Err(error) => {
                last_error = Some(error);
                if attempt_index + 1 >= backoff.len() {
                    break;
                }
                sleep(*delay).await;
            }
        }
    }

    Err(last_error.unwrap_or_else(|| AppError::Other("Reconnect failed".to_string())))
}

#[cfg(test)]
mod tests {
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };

    use super::{reconnect_with_policy, ReconnectPolicy};
    use crate::errors::AppError;

    #[tokio::test]
    async fn reconnect_retries_until_success() {
        let attempts = Arc::new(AtomicUsize::new(0));
        let attempts_ref = attempts.clone();
        reconnect_with_policy(
            ReconnectPolicy {
                max_attempts: 3,
                backoff_base_ms: 1,
                backoff_max_ms: 1,
                jitter_ratio: 0.0,
            },
            move || {
                let attempts_ref = attempts_ref.clone();
                async move {
                    let current = attempts_ref.fetch_add(1, Ordering::SeqCst);
                    if current < 2 {
                        Err(AppError::Other("retry".to_string()))
                    } else {
                        Ok(())
                    }
                }
            },
        )
        .await
        .expect("reconnect should eventually succeed");
        assert_eq!(attempts.load(Ordering::SeqCst), 3);
    }
}
