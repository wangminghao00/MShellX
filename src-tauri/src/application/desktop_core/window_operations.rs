use std::sync::Arc;

use dashmap::DashMap;
use tokio::sync::Mutex as AsyncMutex;

#[derive(Debug, Clone, Default)]
pub struct DesktopWindowOperationRegistry {
    locks: Arc<DashMap<String, Arc<AsyncMutex<()>>>>,
}

impl DesktopWindowOperationRegistry {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn lock(&self, window_label: &str) -> Arc<AsyncMutex<()>> {
        self.locks
            .entry(window_label.to_string())
            .or_insert_with(|| Arc::new(AsyncMutex::new(())))
            .clone()
    }
}

#[cfg(test)]
mod tests {
    use super::DesktopWindowOperationRegistry;

    #[test]
    fn same_window_label_reuses_same_lock() {
        let registry = DesktopWindowOperationRegistry::new();

        let first = registry.lock("desktop-window-1");
        let second = registry.lock("desktop-window-1");

        assert!(std::sync::Arc::ptr_eq(&first, &second));
    }

    #[test]
    fn different_window_labels_get_distinct_locks() {
        let registry = DesktopWindowOperationRegistry::new();

        let first = registry.lock("desktop-window-1");
        let second = registry.lock("desktop-window-2");

        assert!(!std::sync::Arc::ptr_eq(&first, &second));
    }
}
