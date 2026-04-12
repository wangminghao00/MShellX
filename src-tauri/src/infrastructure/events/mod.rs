use std::sync::OnceLock;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

pub const TOPIC_SYSTEM_SSH: &str = "system-ssh";
pub const TOPIC_SYSTEM_SFTP: &str = "system-sftp";
pub const TOPIC_TRANSFER_PROGRESS: &str = "transfer:progress";
pub const TOPIC_TRANSFER_RETRY: &str = "transfer:retry";
pub const TOPIC_TRANSFER_STATE: &str = "transfer:state";

static EVENT_APP: OnceLock<AppHandle> = OnceLock::new();

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SystemTopic {
    Ssh,
    Sftp,
    TransferProgress,
    TransferRetry,
    TransferState,
}

impl SystemTopic {
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ssh => TOPIC_SYSTEM_SSH,
            Self::Sftp => TOPIC_SYSTEM_SFTP,
            Self::TransferProgress => TOPIC_TRANSFER_PROGRESS,
            Self::TransferRetry => TOPIC_TRANSFER_RETRY,
            Self::TransferState => TOPIC_TRANSFER_STATE,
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
