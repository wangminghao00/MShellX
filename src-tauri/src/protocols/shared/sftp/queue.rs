use std::future::Future;
use std::sync::Arc;

use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use tokio::sync::Semaphore;

use crate::errors::{AppError, Result};
use crate::utils;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TransferStatus {
    Pending,
    Running,
    Completed,
    Failed,
    Canceled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferTaskStatus {
    pub task_id: String,
    pub status: TransferStatus,
}

#[derive(Clone)]
pub struct TransferQueue {
    limiter: Arc<Semaphore>,
    tasks: Arc<DashMap<String, TransferStatus>>,
}

impl TransferQueue {
    #[must_use]
    pub fn new(max_concurrent: usize) -> Self {
        Self {
            limiter: Arc::new(Semaphore::new(max_concurrent.max(1))),
            tasks: Arc::new(DashMap::new()),
        }
    }

    pub async fn enqueue<T, F>(&self, task: F) -> Result<T>
    where
        T: Send + 'static,
        F: Future<Output = Result<T>> + Send,
    {
        let task_id = utils::generate_id();
        self.enqueue_with_id(task_id, task).await
    }

    pub async fn enqueue_with_id<T, F>(&self, task_id: String, task: F) -> Result<T>
    where
        T: Send + 'static,
        F: Future<Output = Result<T>> + Send,
    {
        self.tasks.insert(task_id.clone(), TransferStatus::Pending);

        let permit = self
            .limiter
            .clone()
            .acquire_owned()
            .await
            .map_err(|e| AppError::Ssh(format!("Acquire transfer permit failed - {e}")))?;

        self.tasks.insert(task_id.clone(), TransferStatus::Running);
        let result = task.await;
        drop(permit);

        let status = match &result {
            Ok(_) => TransferStatus::Completed,
            Err(error) if is_cancelled_error(error) => TransferStatus::Canceled,
            Err(_) => TransferStatus::Failed,
        };
        self.tasks.insert(task_id.clone(), status);
        let _ = self.clear_finished();

        result
    }

    pub fn clear_finished(&self) -> usize {
        let removable = self
            .tasks
            .iter()
            .filter_map(|entry| {
                (!matches!(
                    *entry.value(),
                    TransferStatus::Pending | TransferStatus::Running
                ))
                .then_some(entry.key().clone())
            })
            .collect::<Vec<_>>();
        let removed = removable.len();
        for task_id in removable {
            self.tasks.remove(&task_id);
        }
        removed
    }

    pub fn get_status(&self, task_id: &str) -> Option<TransferStatus> {
        self.tasks.get(task_id).map(|entry| *entry.value())
    }

    pub fn list_tasks(&self) -> Vec<TransferTaskStatus> {
        self.tasks
            .iter()
            .map(|entry| TransferTaskStatus {
                task_id: entry.key().clone(),
                status: *entry.value(),
            })
            .collect()
    }
}

fn is_cancelled_error(error: &AppError) -> bool {
    error
        .to_string()
        .eq_ignore_ascii_case("SSH error: Transfer cancelled")
}
