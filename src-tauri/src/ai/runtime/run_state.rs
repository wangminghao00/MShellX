use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use tokio::process::Child;
use tokio::sync::Mutex as AsyncMutex;

#[derive(Debug, Default)]
struct RunEntry {
    canceled: AtomicBool,
    last_seq: AtomicU64,
    process: Mutex<Option<Arc<AsyncMutex<Child>>>>,
}

#[derive(Clone, Default)]
pub struct RunRegistry {
    inner: Arc<DashMap<String, Arc<RunEntry>>>,
}

impl RunRegistry {
    pub fn ensure(&self, run_id: &str) {
        self.inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
    }

    pub fn attach_process(&self, run_id: &str, child: Arc<AsyncMutex<Child>>) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        if let Ok(mut slot) = entry.process.lock() {
            *slot = Some(child);
        };
    }

    pub fn clear_process(&self, run_id: &str) {
        if let Some(entry) = self.inner.get(run_id) {
            if let Ok(mut slot) = entry.process.lock() {
                *slot = None;
            };
        }
    }

    pub fn cancel(&self, run_id: &str) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        entry.canceled.store(true, Ordering::SeqCst);
        let child = entry.process.lock().ok().and_then(|slot| slot.clone());
        if let Some(child) = child {
            tokio::spawn(async move {
                let mut child = child.lock().await;
                let _ = child.start_kill();
                let _ = child.wait().await;
            });
        }
    }

    pub fn is_canceled(&self, run_id: &str) -> bool {
        self.inner
            .get(run_id)
            .is_some_and(|entry| entry.canceled.load(Ordering::SeqCst))
    }

    pub fn set_last_seq(&self, run_id: &str, seq: u64) {
        let entry = self
            .inner
            .entry(run_id.to_string())
            .or_insert_with(|| Arc::new(RunEntry::default()));
        entry.last_seq.fetch_max(seq, Ordering::SeqCst);
    }

    pub fn last_seq(&self, run_id: &str) -> u64 {
        self.inner
            .get(run_id)
            .map(|entry| entry.last_seq.load(Ordering::SeqCst))
            .unwrap_or(0)
    }
}
