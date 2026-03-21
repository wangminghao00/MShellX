use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use dashmap::DashMap;

#[derive(Debug, Clone)]
pub struct WindowLeaseRegistry {
    leases: Arc<DashMap<String, Instant>>,
    had_window: Arc<AtomicBool>,
    shutdown_requested: Arc<AtomicBool>,
    startup_deadline: Instant,
}

impl WindowLeaseRegistry {
    pub fn new(startup_grace: Duration) -> Self {
        Self {
            leases: Arc::new(DashMap::new()),
            had_window: Arc::new(AtomicBool::new(false)),
            shutdown_requested: Arc::new(AtomicBool::new(false)),
            startup_deadline: Instant::now() + startup_grace,
        }
    }

    pub fn register(&self, window_id: String, ttl: Duration) {
        self.had_window.store(true, Ordering::SeqCst);
        self.leases.insert(window_id, Instant::now() + ttl);
        self.shutdown_requested.store(false, Ordering::SeqCst);
    }

    pub fn heartbeat(&self, window_id: &str, ttl: Duration) {
        self.leases
            .insert(window_id.to_string(), Instant::now() + ttl);
    }

    pub fn release(&self, window_id: &str) -> usize {
        self.leases.remove(window_id);
        let remaining = self.leases.len();
        if remaining == 0 && self.had_window.load(Ordering::SeqCst) {
            self.shutdown_requested.store(true, Ordering::SeqCst);
        }
        remaining
    }

    pub fn reap_expired(&self) -> usize {
        let now = Instant::now();
        let expired = self
            .leases
            .iter()
            .filter(|entry| *entry.value() <= now)
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();
        for key in expired {
            self.leases.remove(&key);
        }
        let remaining = self.leases.len();
        if remaining == 0 {
            if self.had_window.load(Ordering::SeqCst) || Instant::now() >= self.startup_deadline {
                self.shutdown_requested.store(true, Ordering::SeqCst);
            }
        }
        remaining
    }

    pub fn active_count(&self) -> usize {
        self.leases.len()
    }

    pub fn shutdown_requested(&self) -> bool {
        self.shutdown_requested.load(Ordering::SeqCst)
    }
}
