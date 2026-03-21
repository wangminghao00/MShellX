//! Logging service implementation.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use crate::infrastructure::events::{publish_system_topic, SystemTopic};

const LOG_BUFFER_LIMIT: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub level: String,
    pub source: String,
    pub message: String,
    pub created_at: i64,
}

/// Logger service for structured logging.
#[derive(Debug, Clone)]
pub struct LoggerService {
    enabled: Arc<AtomicBool>,
    entries: Arc<Mutex<VecDeque<LogEntry>>>,
}

impl Default for LoggerService {
    fn default() -> Self {
        Self {
            enabled: Arc::new(AtomicBool::new(true)),
            entries: Arc::new(Mutex::new(VecDeque::with_capacity(LOG_BUFFER_LIMIT))),
        }
    }
}

impl LoggerService {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.enabled.store(enabled, Ordering::Relaxed);
    }

    #[must_use]
    pub fn is_enabled(&self) -> bool {
        self.enabled.load(Ordering::Relaxed)
    }

    pub fn log(&self, level: log::Level, msg: &str) {
        self.log_with_source(level, "app", msg);
    }

    pub fn log_with_source(&self, level: log::Level, source: &str, msg: &str) {
        if self.is_enabled() {
            log::log!(level, "[{}] {}", source, msg);
            let entry = LogEntry {
                level: level.as_str().to_lowercase(),
                source: source.to_string(),
                message: msg.to_string(),
                created_at: crate::utils::unix_timestamp_ms() as i64,
            };
            if let Ok(mut entries) = self.entries.lock() {
                if entries.len() >= LOG_BUFFER_LIMIT {
                    entries.pop_front();
                }
                entries.push_back(entry.clone());
            }
            publish_system_topic(SystemTopic::Logger, &entry);
        }
    }

    #[must_use]
    pub fn list(&self) -> Vec<LogEntry> {
        self.entries
            .lock()
            .map(|entries| entries.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn clear(&self) {
        if let Ok(mut entries) = self.entries.lock() {
            entries.clear();
        }
    }

    pub fn info(&self, msg: &str) {
        self.log(log::Level::Info, msg);
    }

    pub fn info_with_source(&self, source: &str, msg: &str) {
        self.log_with_source(log::Level::Info, source, msg);
    }

    pub fn warn(&self, msg: &str) {
        self.log(log::Level::Warn, msg);
    }

    pub fn error(&self, msg: &str) {
        self.log(log::Level::Error, msg);
    }
}
