use std::collections::VecDeque;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, watch};
use tokio::time::Duration;

use crate::ai::models::ChatChunkPayload;
use crate::core::terminal::{TerminalEventPayload, TerminalEventSnapshot};
use crate::services::scheduler::SchedulerTaskEvent;
use crate::types::{ProcessDetailPage, SystemInfoSnapshot};

pub(super) const WS_AUTH_TIMEOUT: Duration = Duration::from_secs(5);
pub(super) const SLOT_ACTIVE_TERMINAL_VIEW: &str = "active-terminal-view";
pub(super) const SLOT_WORKSPACE_SUMMARY: &str = "workspace-summary";
pub(super) const SLOT_SYSTEM_INFO_DETAIL: &str = "system-info-detail";
pub(super) const SLOT_PROCESS_MANAGER_DETAIL: &str = "process-manager-detail";
pub(super) const SLOT_SCHEDULER_EVENTS: &str = "scheduler-events";
pub(super) const SLOT_AI_RUN_STREAM: &str = "ai-run-stream";
pub(super) const TERMINAL_HISTORY_LINE_LIMIT: usize = 500;

#[derive(Debug, Clone)]
pub(super) struct RealtimeConnection {
    pub sender: mpsc::UnboundedSender<RealtimeServerMessage>,
}

#[derive(Debug, Clone)]
pub(super) struct RealtimeServerRuntime {
    pub url: String,
    pub token: String,
}

#[derive(Debug, Clone)]
pub(super) struct BufferedTerminalEntry {
    pub payload: TerminalEventPayload,
    pub line_count: usize,
}

#[derive(Debug, Default)]
pub(super) struct TerminalHistoryState {
    pub entries: VecDeque<BufferedTerminalEntry>,
    pub line_count: usize,
}

#[derive(Debug, Default)]
pub(super) struct TerminalHistoryBuffer {
    state: Mutex<TerminalHistoryState>,
}

impl TerminalHistoryBuffer {
    pub fn push(&self, payload: &TerminalEventPayload) {
        match payload.kind.as_str() {
            "stdout" | "stderr" => self.push_stream(payload),
            _ => {}
        }
    }

    pub fn snapshot(&self, session_id: &str) -> TerminalEventSnapshot {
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
            let line_count = super::service_helpers::count_terminal_history_lines(&payload.data);
            Self::push_entry(&mut state, payload.clone(), line_count);
        }
    }

    fn push_entry(
        state: &mut TerminalHistoryState,
        payload: TerminalEventPayload,
        line_count: usize,
    ) {
        state.entries.push_back(BufferedTerminalEntry {
            payload,
            line_count,
        });
        state.line_count += line_count;

        while state.line_count > TERMINAL_HISTORY_LINE_LIMIT {
            if let Some(removed) = state.entries.pop_front() {
                state.line_count = state.line_count.saturating_sub(removed.line_count);
            } else {
                break;
            }
        }
    }
}

#[derive(Debug, Clone)]
pub(super) struct SessionSupervisorHandle {
    pub wake_tx: watch::Sender<u64>,
}

#[derive(Debug, Clone)]
pub(super) struct SummarySubscription {
    pub slot_key: String,
    pub connection_id: String,
    pub session_id: String,
    pub generation: u64,
    pub interval_ms: u64,
}

#[derive(Debug, Clone)]
pub(super) struct SystemInfoDetailSubscription {
    pub slot_key: String,
    pub connection_id: String,
    pub session_id: String,
    pub generation: u64,
    pub interval_ms: u64,
}

#[derive(Debug, Clone)]
pub(super) struct ProcessDetailSubscription {
    pub slot_key: String,
    pub connection_id: String,
    pub session_id: String,
    pub generation: u64,
    pub interval_ms: u64,
    pub query: String,
    pub sort_key: String,
    pub sort_direction: String,
    pub status_filter: String,
    pub page: u32,
    pub page_size: u32,
    pub include_ports_for_current_page: bool,
}

#[derive(Debug, Default, Clone)]
pub(super) struct SessionMonitorDemand {
    pub summaries: Vec<SummarySubscription>,
    pub system_info_details: Vec<SystemInfoDetailSubscription>,
    pub process_details: Vec<ProcessDetailSubscription>,
}

impl SessionMonitorDemand {
    pub fn is_empty(&self) -> bool {
        self.summaries.is_empty()
            && self.system_info_details.is_empty()
            && self.process_details.is_empty()
    }

    pub fn min_interval_ms(&self) -> u64 {
        self.summaries
            .iter()
            .map(|item| item.interval_ms)
            .chain(self.system_info_details.iter().map(|item| item.interval_ms))
            .chain(self.process_details.iter().map(|item| item.interval_ms))
            .min()
            .unwrap_or(5_000)
            .max(250)
    }
}

#[derive(Debug, Clone)]
pub(super) struct SubscriptionState {
    pub connection_id: String,
    pub request: RealtimeSubscribeRequest,
}

#[derive(Debug, Clone)]
pub(super) struct TerminalViewOwner {
    pub connection_id: String,
    pub window_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealtimeAuthRequest {
    pub token: String,
    pub window_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealtimeMonitorDetailRequest {
    pub session_id: String,
    pub generation: u64,
    pub interval_ms: Option<u64>,
    pub query: Option<String>,
    pub sort_key: Option<String>,
    pub sort_direction: Option<String>,
    pub status_filter: Option<String>,
    pub page: Option<u32>,
    pub page_size: Option<u32>,
    pub include_ports_for_current_page: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(super) enum RealtimeClientMessage {
    Auth(RealtimeAuthRequest),
    Subscribe(RealtimeSubscribeRequest),
    Unsubscribe(RealtimeUnsubscribeRequest),
    TerminalWrite {
        session_id: String,
        data: String,
    },
    TerminalResize {
        session_id: String,
        rows: u16,
        cols: u16,
    },
    Ping {
        ts: u64,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "slotId",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(super) enum RealtimeSubscribeRequest {
    #[serde(rename = "active-terminal-view")]
    ActiveTerminalView { session_id: String, generation: u64 },
    #[serde(rename = "workspace-summary")]
    WorkspaceSummary {
        session_id: String,
        generation: u64,
        interval_ms: Option<u64>,
    },
    #[serde(rename = "system-info-detail")]
    SystemInfoDetail(RealtimeMonitorDetailRequest),
    #[serde(rename = "process-manager-detail")]
    ProcessManagerDetail(RealtimeMonitorDetailRequest),
    #[serde(rename = "scheduler-events")]
    SchedulerEvents { session_id: String, generation: u64 },
    #[serde(rename = "ai-run-stream")]
    AiRunStream { session_id: String, generation: u64 },
}

impl RealtimeSubscribeRequest {
    pub fn slot_id(&self) -> &'static str {
        match self {
            Self::ActiveTerminalView { .. } => SLOT_ACTIVE_TERMINAL_VIEW,
            Self::WorkspaceSummary { .. } => SLOT_WORKSPACE_SUMMARY,
            Self::SystemInfoDetail(_) => SLOT_SYSTEM_INFO_DETAIL,
            Self::ProcessManagerDetail(_) => SLOT_PROCESS_MANAGER_DETAIL,
            Self::SchedulerEvents { .. } => SLOT_SCHEDULER_EVENTS,
            Self::AiRunStream { .. } => SLOT_AI_RUN_STREAM,
        }
    }

    pub fn session_id(&self) -> &str {
        match self {
            Self::ActiveTerminalView { session_id, .. } => session_id,
            Self::WorkspaceSummary { session_id, .. } => session_id,
            Self::SystemInfoDetail(request) | Self::ProcessManagerDetail(request) => {
                &request.session_id
            }
            Self::SchedulerEvents { session_id, .. } => session_id,
            Self::AiRunStream { session_id, .. } => session_id,
        }
    }

    pub fn generation(&self) -> u64 {
        match self {
            Self::ActiveTerminalView { generation, .. } => *generation,
            Self::WorkspaceSummary { generation, .. } => *generation,
            Self::SystemInfoDetail(request) | Self::ProcessManagerDetail(request) => {
                request.generation
            }
            Self::SchedulerEvents { generation, .. } => *generation,
            Self::AiRunStream { generation, .. } => *generation,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealtimeUnsubscribeRequest {
    pub slot_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub(super) enum RealtimeServerMessage {
    Auth {
        ok: bool,
    },
    Subscribed {
        slot_id: String,
        session_id: String,
        generation: u64,
    },
    Unsubscribed {
        slot_id: String,
    },
    TerminalSnapshot {
        session_id: String,
        events: Vec<TerminalEventPayload>,
    },
    TerminalEvent {
        session_id: String,
        kind: String,
        data: String,
        seq: u64,
    },
    MonitorSummary {
        slot_id: String,
        session_id: String,
        generation: u64,
        snapshot: crate::types::MonitorSummarySnapshot,
    },
    MonitorSystemInfoDetail {
        slot_id: String,
        session_id: String,
        generation: u64,
        snapshot: SystemInfoSnapshot,
    },
    MonitorProcessDetail {
        slot_id: String,
        session_id: String,
        generation: u64,
        page: ProcessDetailPage,
    },
    SessionStatus {
        session_id: String,
        status: String,
        detail: Option<String>,
    },
    SchedulerEvent {
        slot_id: String,
        session_id: String,
        generation: u64,
        event: SchedulerTaskEvent,
    },
    #[serde(rename = "chunk")]
    Chunk {
        slot_id: String,
        session_id: String,
        generation: u64,
        run_id: String,
        seq: u64,
        payload: ChatChunkPayload,
    },
    #[serde(rename = "done")]
    Done {
        slot_id: String,
        session_id: String,
        generation: u64,
        run_id: String,
    },
    #[serde(rename = "error")]
    AiError {
        slot_id: String,
        session_id: String,
        generation: u64,
        run_id: String,
        message: String,
    },
    #[serde(rename = "cancel")]
    Cancel {
        slot_id: String,
        session_id: String,
        generation: u64,
        run_id: String,
    },
    Pong {
        ts: u64,
    },
    #[serde(rename = "realtimeError")]
    Error {
        message: String,
    },
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        RealtimeServerMessage, RealtimeSubscribeRequest, SLOT_AI_RUN_STREAM, SLOT_SCHEDULER_EVENTS,
    };
    use crate::services::scheduler::SchedulerTaskEvent;

    #[test]
    fn scheduler_events_slot_metadata_stays_stable() {
        let request = RealtimeSubscribeRequest::SchedulerEvents {
            session_id: "scheduler".to_string(),
            generation: 9,
        };

        assert_eq!(request.slot_id(), SLOT_SCHEDULER_EVENTS);
        assert_eq!(request.session_id(), "scheduler");
        assert_eq!(request.generation(), 9);
    }

    #[test]
    fn contract_scheduler_events_subscribe_request_deserializes_stably() {
        let request: RealtimeSubscribeRequest = serde_json::from_value(json!({
            "slotId": "scheduler-events",
            "sessionId": "scheduler",
            "generation": 4
        }))
        .expect("scheduler subscribe should decode");

        assert_eq!(request.slot_id(), "scheduler-events");
        assert_eq!(request.session_id(), "scheduler");
        assert_eq!(request.generation(), 4);
    }

    #[test]
    fn ai_run_stream_slot_metadata_stays_stable() {
        let request = RealtimeSubscribeRequest::AiRunStream {
            session_id: "run-42".to_string(),
            generation: 7,
        };

        assert_eq!(request.slot_id(), SLOT_AI_RUN_STREAM);
        assert_eq!(request.session_id(), "run-42");
        assert_eq!(request.generation(), 7);
    }

    #[test]
    fn contract_scheduler_event_server_message_serializes_stably() {
        let message = RealtimeServerMessage::SchedulerEvent {
            slot_id: "scheduler-events".to_string(),
            session_id: "scheduler".to_string(),
            generation: 12,
            event: SchedulerTaskEvent {
                task_id: "task-1".to_string(),
                task_name: "Nightly".to_string(),
                status: "running".to_string(),
                message: "Task started".to_string(),
                created_at: 123,
            },
        };

        let encoded =
            serde_json::to_value(message).expect("scheduler server message should encode");

        assert_eq!(encoded["type"], json!("schedulerEvent"));
        assert_eq!(encoded["slotId"], json!("scheduler-events"));
        assert_eq!(encoded["sessionId"], json!("scheduler"));
        assert_eq!(encoded["generation"], json!(12));
        assert_eq!(encoded["event"]["taskId"], json!("task-1"));
        assert_eq!(encoded["event"]["status"], json!("running"));
    }
}
