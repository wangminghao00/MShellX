use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::RwLock;
use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use serde::Serialize;
use tauri::AppHandle;

use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::core::terminal::{TerminalEventPayload, TerminalEventSnapshot};
use crate::errors::{AppError, Result};
use crate::infrastructure::events::{
    bind_event_publisher, publish_system_topic as publish_shared_system_topic, publish_topic,
    SystemTopic, TOPIC_RUNTIME_SESSION_STATUS, TOPIC_RUNTIME_TERMINAL_EVENT,
};
use crate::infrastructure::monitoring::SystemMonitor;

const TERMINAL_HISTORY_LINE_LIMIT: usize = 500;
const TERMINAL_HISTORY_ENTRY_LIMIT: usize = 2048;
const TERMINAL_HISTORY_BYTE_LIMIT: usize = 1024 * 1024;

#[derive(Debug, Clone)]
struct BufferedTerminalEntry {
    payload: TerminalEventPayload,
    line_count: usize,
    byte_count: usize,
}

#[derive(Debug, Default)]
struct TerminalHistoryState {
    entries: VecDeque<BufferedTerminalEntry>,
    line_count: usize,
    byte_count: usize,
}

#[derive(Debug, Default)]
struct TerminalHistoryBuffer {
    state: Mutex<TerminalHistoryState>,
}

impl TerminalHistoryBuffer {
    fn push(&self, payload: &TerminalEventPayload) {
        match payload.kind.as_str() {
            "output" | "error" => self.push_stream(payload),
            _ => {}
        }
    }

    fn snapshot(&self, session_id: &str) -> TerminalEventSnapshot {
        let events = self
            .state
            .lock()
            .map(|state| {
                state
                    .entries
                    .iter()
                    .map(|entry| TerminalEventPayload {
                        seq: entry.payload.seq,
                        session_id: session_id.to_string(),
                        kind: entry.payload.kind.clone(),
                        data: entry.payload.data.clone(),
                    })
                    .collect()
            })
            .unwrap_or_default();
        TerminalEventSnapshot { events }
    }

    fn push_stream(&self, payload: &TerminalEventPayload) {
        if payload.data.is_empty() {
            return;
        }

        if let Ok(mut state) = self.state.lock() {
            let line_count = count_terminal_history_lines(&payload.data);
            let byte_count = payload.data.len();
            state.entries.push_back(BufferedTerminalEntry {
                payload: payload.clone(),
                line_count,
                byte_count,
            });
            state.line_count += line_count;
            state.byte_count += byte_count;

            while state.line_count > TERMINAL_HISTORY_LINE_LIMIT
                || state.byte_count > TERMINAL_HISTORY_BYTE_LIMIT
                || state.entries.len() > TERMINAL_HISTORY_ENTRY_LIMIT
            {
                if let Some(removed) = state.entries.pop_front() {
                    state.line_count = state.line_count.saturating_sub(removed.line_count);
                    state.byte_count = state.byte_count.saturating_sub(removed.byte_count);
                } else {
                    break;
                }
            }
        }
    }
}

#[derive(Clone)]
pub struct RuntimeEventService {
    app: Arc<RwLock<Option<AppHandle>>>,
    terminal_seq: Arc<DashMap<String, Arc<AtomicU64>>>,
    terminal_history: Arc<DashMap<String, Arc<TerminalHistoryBuffer>>>,
}

impl std::fmt::Debug for RuntimeEventService {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RuntimeEventService")
            .field("app_bound", &self.app.read().ok().and_then(|guard| guard.clone()).is_some())
            .finish_non_exhaustive()
    }
}

impl RuntimeEventService {
    #[must_use]
    pub fn new(_registry: RuntimeSessionRegistry, _monitor: SystemMonitor) -> Self {
        Self {
            app: Arc::new(RwLock::new(None)),
            terminal_seq: Arc::new(DashMap::new()),
            terminal_history: Arc::new(DashMap::new()),
        }
    }

    pub fn bind_app_handle(&self, app: AppHandle) {
        bind_event_publisher(app.clone());
        if let Ok(mut guard) = self.app.write() {
            *guard = Some(app);
        }
    }

    pub fn app_handle(&self) -> Result<AppHandle> {
        self.app
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .ok_or_else(|| AppError::Other("Application handle is not bound".to_string()))
    }

    pub fn publish_system_topic(&self, topic: SystemTopic, payload: impl Serialize + Clone) {
        publish_shared_system_topic(topic, payload);
    }

    pub fn clear_terminal_session(&self, session_id: &str) {
        self.terminal_seq.remove(session_id);
        self.terminal_history.remove(session_id);
    }

    pub fn snapshot_buffer(&self, session_id: &str) -> TerminalEventSnapshot {
        self.terminal_history
            .get(session_id)
            .map(|entry| entry.value().snapshot(session_id))
            .unwrap_or_default()
    }

    pub fn broadcast_terminal_event(&self, session_id: &str, kind: &str, data: &str) {
        let payload = self.push_terminal_event(session_id, kind, data);
        self.history_buffer(session_id).push(&payload);
        publish_topic(TOPIC_RUNTIME_TERMINAL_EVENT, payload.clone());
        self.broadcast_session_status_if_needed(session_id, kind, data);
    }

    fn broadcast_session_status_if_needed(&self, session_id: &str, kind: &str, data: &str) {
        let status = if kind == "status" && data == "connected" {
            Some(("connected".to_string(), None))
        } else if kind == "status" && data.starts_with("closed") {
            Some(("disconnected".to_string(), Some(data.to_string())))
        } else if kind == "error" {
            Some(("error".to_string(), Some(data.to_string())))
        } else {
            None
        };

        if let Some((status, detail)) = status {
            publish_topic(
                TOPIC_RUNTIME_SESSION_STATUS,
                serde_json::json!({
                    "type": "sessionStatus",
                    "sessionId": session_id,
                    "status": status,
                    "detail": detail,
                }),
            );
        }
    }

    fn next_terminal_seq(&self, session_id: &str) -> u64 {
        let counter = self
            .terminal_seq
            .entry(session_id.to_string())
            .or_insert_with(|| Arc::new(AtomicU64::new(0)))
            .clone();
        counter.fetch_add(1, Ordering::SeqCst) + 1
    }

    fn push_terminal_event(
        &self,
        session_id: &str,
        kind: &str,
        data: &str,
    ) -> TerminalEventPayload {
        TerminalEventPayload {
            seq: self.next_terminal_seq(session_id),
            session_id: session_id.to_string(),
            kind: kind.to_string(),
            data: data.to_string(),
        }
    }

    fn history_buffer(&self, session_id: &str) -> Arc<TerminalHistoryBuffer> {
        self.terminal_history
            .entry(session_id.to_string())
            .or_insert_with(|| Arc::new(TerminalHistoryBuffer::default()))
            .clone()
    }
}

fn count_terminal_history_lines(data: &str) -> usize {
    data.as_bytes()
        .iter()
        .filter(|byte| **byte == b'\n')
        .count()
}

#[cfg(test)]
mod tests {
    use super::{
        TerminalHistoryBuffer, TERMINAL_HISTORY_BYTE_LIMIT, TERMINAL_HISTORY_ENTRY_LIMIT,
        TERMINAL_HISTORY_LINE_LIMIT,
    };
    use crate::core::terminal::TerminalEventPayload;

    fn payload(seq: u64, data: impl Into<String>) -> TerminalEventPayload {
        TerminalEventPayload {
            seq,
            session_id: "session-a".to_string(),
            kind: "output".to_string(),
            data: data.into(),
        }
    }

    #[test]
    fn terminal_history_bounds_non_newline_chunks() {
        let history = TerminalHistoryBuffer::default();

        for seq in 1..=(TERMINAL_HISTORY_ENTRY_LIMIT as u64 + 128) {
            history.push(&payload(seq, "x".repeat(1024)));
        }

        let state = history.state.lock().expect("history state lock");
        assert!(state.entries.len() <= TERMINAL_HISTORY_ENTRY_LIMIT);
        assert!(state.byte_count <= TERMINAL_HISTORY_BYTE_LIMIT);
    }

    #[test]
    fn terminal_history_bounds_newline_heavy_output() {
        let history = TerminalHistoryBuffer::default();

        for seq in 1..=(TERMINAL_HISTORY_LINE_LIMIT as u64 + 200) {
            history.push(&payload(seq, "line\n"));
        }

        let state = history.state.lock().expect("history state lock");
        assert!(state.line_count <= TERMINAL_HISTORY_LINE_LIMIT);
    }
}

