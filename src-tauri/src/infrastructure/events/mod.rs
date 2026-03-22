use std::sync::OnceLock;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const TOPIC_SYSTEM_SCHEDULER: &str = "system-scheduler";
pub const TOPIC_SYSTEM_SSH: &str = "system-ssh";
pub const TOPIC_SYSTEM_SFTP: &str = "system-sftp";
pub const TOPIC_SYSTEM_LOGGER: &str = "system-logger";
pub const TOPIC_RUNTIME_SESSION_STATUS: &str = "runtime-session-status";
pub const TOPIC_RUNTIME_TERMINAL_EVENT: &str = "runtime-terminal-event";

static EVENT_APP: OnceLock<AppHandle> = OnceLock::new();

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SystemTopic {
    Scheduler,
    Ssh,
    Sftp,
    Logger,
}

impl SystemTopic {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Scheduler => TOPIC_SYSTEM_SCHEDULER,
            Self::Ssh => TOPIC_SYSTEM_SSH,
            Self::Sftp => TOPIC_SYSTEM_SFTP,
            Self::Logger => TOPIC_SYSTEM_LOGGER,
        }
    }
}

pub fn publish_topic(topic: &str, payload: impl Serialize + Clone) {
    if let Some(app) = EVENT_APP.get() {
        let _ = app.emit(topic, payload);
    } else {
        log::debug!("System topic event queued before app binding: {topic}");
    }
}

pub fn publish_system_topic(topic: SystemTopic, payload: impl Serialize + Clone) {
    publish_topic(topic.as_str(), payload);
}

pub fn bind_event_publisher(app: AppHandle) {
    let _ = EVENT_APP.set(app);
}
