use std::sync::Arc;

use dashmap::DashMap;

use crate::errors::{AppError, Result};
use crate::types::DesktopSessionDescriptorDto;

#[derive(Debug, Clone)]
pub struct DesktopSessionRecord {
    pub descriptor: DesktopSessionDescriptorDto,
    pub window_label: String,
}

#[derive(Debug, Clone, Default)]
pub struct DesktopSessionDirectory {
    sessions: Arc<DashMap<String, DesktopSessionRecord>>,
}

impl DesktopSessionDirectory {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn insert(&self, descriptor: DesktopSessionDescriptorDto, window_label: String) {
        self.sessions.insert(
            descriptor.session_id.clone(),
            DesktopSessionRecord {
                descriptor,
                window_label,
            },
        );
    }

    pub fn remove(&self, session_id: &str) -> Option<DesktopSessionRecord> {
        self.sessions.remove(session_id).map(|(_, record)| record)
    }

    pub fn record(&self, session_id: &str) -> Result<DesktopSessionRecord> {
        self.sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))
    }

    pub fn session_ids_for_window(&self, window_label: &str) -> Vec<String> {
        self.sessions
            .iter()
            .filter_map(|entry| {
                (entry.value().window_label == window_label).then(|| entry.key().clone())
            })
            .collect()
    }

    pub fn session_ids(&self) -> Vec<String> {
        self.sessions
            .iter()
            .map(|entry| entry.key().clone())
            .collect()
    }
}
