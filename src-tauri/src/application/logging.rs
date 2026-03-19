use crate::infrastructure::logging::{LogEntry, LoggerService};

#[derive(Debug, Clone)]
pub struct LoggingApplicationService {
    inner: LoggerService,
}

impl LoggingApplicationService {
    #[must_use]
    pub fn new(inner: LoggerService) -> Self {
        Self { inner }
    }

    pub fn list(&self) -> Vec<LogEntry> {
        self.inner.list()
    }

    pub fn clear(&self) {
        self.inner.clear();
    }

    pub fn set_enabled(&self, enabled: bool) {
        self.inner.set_enabled(enabled);
    }

    #[must_use]
    pub fn inner(&self) -> &LoggerService {
        &self.inner
    }
}
