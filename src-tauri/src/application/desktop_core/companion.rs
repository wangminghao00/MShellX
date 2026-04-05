use std::sync::Arc;

use dashmap::DashMap;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{
    DesktopCompanionChatMessage, DesktopCompanionSharedFile, DesktopCompanionState,
};
use crate::utils;

#[derive(Debug, Clone)]
pub struct DesktopCompanionFileSeed {
    pub name: String,
    pub size: u64,
    pub mime_type: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct DesktopCompanionStore {
    state: Arc<DashMap<String, DesktopCompanionState>>,
}

impl DesktopCompanionStore {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn init_session(&self, session_id: &str) {
        self.state
            .entry(session_id.to_string())
            .or_insert_with(DesktopCompanionState::default);
    }

    pub fn remove_session(&self, session_id: &str) {
        self.state.remove(session_id);
    }

    pub fn snapshot(&self, session_id: &str) -> DesktopCompanionState {
        self.state
            .get(session_id)
            .map(|entry| entry.value().clone())
            .unwrap_or_default()
    }

    pub fn add_chat_message(&self, session_id: &str, text: &str) -> Result<DesktopCompanionState> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Err(AppError::InvalidArgumentRequired("text"));
        }
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        entry.chat_messages.insert(
            0,
            DesktopCompanionChatMessage {
                id: utils::generate_id(),
                text: trimmed.to_string(),
                created_at: utils::unix_timestamp_ms().min(i64::MAX as u64) as i64,
            },
        );
        Ok(entry.clone())
    }

    pub fn stage_files(
        &self,
        session_id: &str,
        files: Vec<DesktopCompanionFileSeed>,
        legacy_mode: bool,
    ) -> DesktopCompanionState {
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        let mut mapped = files
            .into_iter()
            .filter(|file| !file.name.trim().is_empty())
            .map(|file| DesktopCompanionSharedFile {
                id: utils::generate_id(),
                name: file.name.trim().to_string(),
                size: file.size,
                mime_type: file
                    .mime_type
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned),
            })
            .collect::<Vec<_>>();
        if legacy_mode {
            mapped.truncate(1);
        }
        if !mapped.is_empty() {
            let mut combined = mapped;
            combined.extend(entry.shared_files.iter().cloned());
            entry.shared_files = combined;
        }
        entry.clone()
    }

    pub fn remove_file(&self, session_id: &str, file_id: &str) -> DesktopCompanionState {
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        entry.shared_files.retain(|file| file.id != file_id);
        entry.clone()
    }

    pub fn set_recording(&self, session_id: &str, recording: bool) -> DesktopCompanionState {
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        entry.tools.is_recording = recording;
        if !recording {
            entry.tools.last_recording_saved_at =
                Some(utils::unix_timestamp_ms().min(i64::MAX as u64) as i64);
        }
        entry.clone()
    }

    pub fn note_screenshot(&self, session_id: &str) -> DesktopCompanionState {
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        entry.tools.last_screenshot_at =
            Some(utils::unix_timestamp_ms().min(i64::MAX as u64) as i64);
        entry.clone()
    }

    pub fn note_print_preview(&self, session_id: &str) -> DesktopCompanionState {
        let mut entry = self.state.entry(session_id.to_string()).or_default();
        entry.tools.last_print_preview_at =
            Some(utils::unix_timestamp_ms().min(i64::MAX as u64) as i64);
        entry.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::{DesktopCompanionFileSeed, DesktopCompanionStore};

    #[test]
    fn chat_messages_are_prepended_and_trimmed() {
        let store = DesktopCompanionStore::new();
        store.init_session("session-a");

        let snapshot = store
            .add_chat_message("session-a", "  hello world  ")
            .expect("chat message should be accepted");

        assert_eq!(snapshot.chat_messages.len(), 1);
        assert_eq!(snapshot.chat_messages[0].text, "hello world");
    }

    #[test]
    fn staged_files_respect_legacy_mode() {
        let store = DesktopCompanionStore::new();
        store.init_session("session-b");

        let snapshot = store.stage_files(
            "session-b",
            vec![
                DesktopCompanionFileSeed {
                    name: "a.txt".to_string(),
                    size: 1,
                    mime_type: Some("text/plain".to_string()),
                },
                DesktopCompanionFileSeed {
                    name: "b.txt".to_string(),
                    size: 2,
                    mime_type: Some("text/plain".to_string()),
                },
            ],
            true,
        );

        assert_eq!(snapshot.shared_files.len(), 1);
        assert_eq!(snapshot.shared_files[0].name, "a.txt");
    }

    #[test]
    fn staged_files_can_be_removed() {
        let store = DesktopCompanionStore::new();
        store.init_session("session-c");

        let staged = store.stage_files(
            "session-c",
            vec![DesktopCompanionFileSeed {
                name: "demo.bin".to_string(),
                size: 42,
                mime_type: None,
            }],
            false,
        );
        let file_id = staged.shared_files[0].id.clone();

        let snapshot = store.remove_file("session-c", &file_id);

        assert!(snapshot.shared_files.is_empty());
    }

    #[test]
    fn screenshot_and_print_preview_are_timestamped() {
        let store = DesktopCompanionStore::new();
        store.init_session("session-d");

        let screenshot = store.note_screenshot("session-d");
        let printed = store.note_print_preview("session-d");

        assert!(screenshot.tools.last_screenshot_at.is_some());
        assert!(printed.tools.last_print_preview_at.is_some());
    }

    #[test]
    fn recording_state_tracks_active_and_saved_transitions() {
        let store = DesktopCompanionStore::new();
        store.init_session("session-e");

        let active = store.set_recording("session-e", true);
        assert!(active.tools.is_recording);
        assert!(active.tools.last_recording_saved_at.is_none());

        let stopped = store.set_recording("session-e", false);
        assert!(!stopped.tools.is_recording);
        assert!(stopped.tools.last_recording_saved_at.is_some());
    }
}
