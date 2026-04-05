use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::sync::RwLock;
use std::time::Instant;

#[path = "service_connection.rs"]
mod service_connection;
#[path = "service_helpers.rs"]
mod service_helpers;
#[path = "service_protocol.rs"]
mod service_protocol;

use dashmap::DashMap;
use serde::Serialize;
use tauri::AppHandle;
use tokio::sync::{watch, Mutex as AsyncMutex};
use tokio::time::{sleep, Duration};

use crate::ai::models::ChatChunk;
use crate::ai::transport::ws::{map_chat_chunk, AiWsEnvelope};
use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::core::terminal::{TerminalEventPayload, TerminalEventSnapshot};
use crate::errors::{AppError, Result};
use crate::infrastructure::events::{
    bind_event_publisher, publish_system_topic as publish_shared_system_topic, SystemTopic,
};
use crate::infrastructure::monitoring::build_monitor_summary;
use crate::infrastructure::monitoring::SystemMonitor;
use crate::services::scheduler::SchedulerTaskEvent;
use crate::types::{ProcessInfo, SystemInfoSnapshot};

use self::service_helpers::build_process_detail_page;
use self::service_protocol::{
    ProcessDetailSubscription, RealtimeConnection, RealtimeServerMessage, RealtimeServerRuntime,
    RealtimeSubscribeRequest, SessionMonitorDemand, SessionSupervisorHandle, SubscriptionState,
    SummarySubscription, SystemInfoDetailSubscription, TerminalHistoryBuffer, TerminalViewOwner,
    SLOT_AI_RUN_STREAM, SLOT_PROCESS_MANAGER_DETAIL, SLOT_SCHEDULER_EVENTS,
    SLOT_SYSTEM_INFO_DETAIL, SLOT_WORKSPACE_SUMMARY,
};
use super::config::WebSocketRuntimeConfig;

#[derive(Clone)]
pub struct WebSocketService {
    app: Arc<RwLock<Option<AppHandle>>>,
    registry: RuntimeSessionRegistry,
    monitor: SystemMonitor,
    runtime: Arc<AsyncMutex<Option<RealtimeServerRuntime>>>,
    terminal_seq: Arc<DashMap<String, Arc<AtomicU64>>>,
    terminal_history: Arc<DashMap<String, Arc<TerminalHistoryBuffer>>>,
    connections: Arc<DashMap<String, RealtimeConnection>>,
    subscriptions: Arc<DashMap<String, SubscriptionState>>,
    terminal_view_owners: Arc<DashMap<String, TerminalViewOwner>>,
    session_supervisors: Arc<DashMap<String, SessionSupervisorHandle>>,
}

impl std::fmt::Debug for WebSocketService {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("WebSocketService")
            .field("connections", &self.connections.len())
            .field("subscriptions", &self.subscriptions.len())
            .field("session_supervisors", &self.session_supervisors.len())
            .finish()
    }
}

impl WebSocketService {
    #[must_use]
    pub fn new(registry: RuntimeSessionRegistry, monitor: SystemMonitor) -> Self {
        Self {
            app: Arc::new(RwLock::new(None)),
            registry,
            monitor,
            runtime: Arc::new(AsyncMutex::new(None)),
            terminal_seq: Arc::new(DashMap::new()),
            terminal_history: Arc::new(DashMap::new()),
            connections: Arc::new(DashMap::new()),
            subscriptions: Arc::new(DashMap::new()),
            terminal_view_owners: Arc::new(DashMap::new()),
            session_supervisors: Arc::new(DashMap::new()),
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

    pub async fn get_config(&self, window_id: String) -> Result<WebSocketRuntimeConfig> {
        let runtime = self.ensure_server_started().await?;
        Ok(WebSocketRuntimeConfig {
            transport: "native-websocket".to_string(),
            url: runtime.url,
            token: runtime.token,
            window_id,
        })
    }

    pub fn publish_system_topic(&self, topic: SystemTopic, payload: impl Serialize + Clone) {
        publish_shared_system_topic(topic, payload);
    }

    pub fn broadcast_scheduler_event(&self, event: SchedulerTaskEvent) {
        for entry in &*self.subscriptions {
            if let RealtimeSubscribeRequest::SchedulerEvents {
                session_id,
                generation,
            } = &entry.value().request
            {
                self.send_to_connection(
                    &entry.value().connection_id,
                    RealtimeServerMessage::SchedulerEvent {
                        slot_id: SLOT_SCHEDULER_EVENTS.to_string(),
                        session_id: session_id.clone(),
                        generation: *generation,
                        event: event.clone(),
                    },
                );
            }
        }
        log::debug!(
            "[realtime-scheduler] broadcast task_id={} status={} subscriptions={}",
            event.task_id,
            event.status,
            self.subscriptions.len()
        );
    }

    pub fn broadcast_ai_chunk(&self, chunk: ChatChunk) {
        let run_id = ai_chunk_run_id(&chunk).to_string();
        for entry in &*self.subscriptions {
            if let RealtimeSubscribeRequest::AiRunStream {
                session_id,
                generation,
            } = &entry.value().request
            {
                if session_id == &run_id {
                    let message =
                        match map_chat_chunk(SLOT_AI_RUN_STREAM, *generation, chunk.clone()) {
                            AiWsEnvelope::Chunk(frame) => RealtimeServerMessage::Chunk {
                                slot_id: frame.slot_id,
                                session_id: frame.session_id,
                                generation: frame.generation,
                                run_id: frame.run_id,
                                seq: frame.seq,
                                payload: frame.payload,
                            },
                            AiWsEnvelope::Done(frame) => RealtimeServerMessage::Done {
                                slot_id: frame.slot_id,
                                session_id: frame.session_id,
                                generation: frame.generation,
                                run_id: frame.run_id,
                            },
                            AiWsEnvelope::Error(frame) => RealtimeServerMessage::AiError {
                                slot_id: frame.slot_id,
                                session_id: frame.session_id,
                                generation: frame.generation,
                                run_id: frame.run_id,
                                message: frame.message,
                            },
                            AiWsEnvelope::Cancel(frame) => RealtimeServerMessage::Cancel {
                                slot_id: frame.slot_id,
                                session_id: frame.session_id,
                                generation: frame.generation,
                                run_id: frame.run_id,
                            },
                        };
                    self.send_to_connection(&entry.value().connection_id, message);
                }
            }
        }
    }

    pub fn clear_terminal_session(&self, session_id: &str) {
        self.terminal_seq.remove(session_id);
        self.terminal_history.remove(session_id);
    }

    #[must_use]
    pub fn snapshot_buffer(&self, session_id: &str) -> TerminalEventSnapshot {
        self.terminal_history
            .get(session_id)
            .map(|entry| entry.value().snapshot(session_id))
            .unwrap_or_default()
    }

    pub fn broadcast_terminal_event(&self, session_id: &str, kind: &str, data: &str) {
        let payload = self.push_terminal_event(session_id, kind, data);
        self.history_buffer(session_id).push(&payload);
        self.send_terminal_event_to_slots(session_id, &payload);
        self.broadcast_session_status_if_needed(session_id, kind, data);
    }

    async fn ensure_supervisor(&self, session_id: &str) -> Result<()> {
        if self.session_supervisors.contains_key(session_id) {
            return Ok(());
        }

        let (wake_tx, wake_rx) = watch::channel(0_u64);
        if self
            .session_supervisors
            .insert(
                session_id.to_string(),
                SessionSupervisorHandle {
                    wake_tx: wake_tx.clone(),
                },
            )
            .is_none()
        {
            let service = self.clone();
            let session_id = session_id.to_string();
            log::info!(
                "[realtime-monitor] supervisor-start session_id={}",
                session_id
            );
            tokio::spawn(async move {
                service.run_session_supervisor(session_id, wake_rx).await;
            });
        }

        Ok(())
    }

    async fn notify_supervisor(&self, session_id: &str) {
        if let Some(entry) = self.session_supervisors.get(session_id) {
            let next = entry.wake_tx.borrow().wrapping_add(1);
            let _ = entry.wake_tx.send(next);
        }
    }

    async fn run_session_supervisor(&self, session_id: String, mut wake_rx: watch::Receiver<u64>) {
        loop {
            let demand = self.collect_session_monitor_demand(&session_id);
            if demand.is_empty() {
                self.session_supervisors.remove(&session_id);
                log::info!(
                    "[realtime-monitor] supervisor-stop session_id={} reason=no-demand",
                    session_id
                );
                break;
            }

            let sampled_started = Instant::now();
            if let Err(error) = self.sample_and_dispatch_monitor(&session_id, &demand).await {
                log::warn!(
                    "Monitor supervisor sampling failed: session_id={}, error={}",
                    session_id,
                    error
                );
            } else {
                log::debug!(
                    "[realtime-monitor] supervisor-sampled session_id={} duration_ms={} summaries={} system_details={} process_details={} min_interval_ms={}",
                    session_id,
                    sampled_started.elapsed().as_millis(),
                    demand.summaries.len(),
                    demand.system_info_details.len(),
                    demand.process_details.len(),
                    demand.min_interval_ms()
                );
            }

            let delay = Duration::from_millis(demand.min_interval_ms());
            tokio::select! {
                _ = sleep(delay) => {}
                changed = wake_rx.changed() => {
                    if changed.is_err() {
                        self.session_supervisors.remove(&session_id);
                        log::info!("[realtime-monitor] supervisor-stop session_id={} reason=wake-channel-closed", session_id);
                        break;
                    }
                }
            }
        }
    }

    fn collect_session_monitor_demand(&self, session_id: &str) -> SessionMonitorDemand {
        let mut demand = SessionMonitorDemand::default();
        for entry in &*self.subscriptions {
            match &entry.value().request {
                RealtimeSubscribeRequest::WorkspaceSummary {
                    session_id: target_session_id,
                    generation,
                    interval_ms,
                } if target_session_id == session_id => {
                    demand.summaries.push(SummarySubscription {
                        slot_key: entry.key().clone(),
                        connection_id: entry.value().connection_id.clone(),
                        session_id: target_session_id.clone(),
                        generation: *generation,
                        interval_ms: interval_ms.unwrap_or(5_000).max(250),
                    })
                }
                RealtimeSubscribeRequest::SystemInfoDetail(request)
                    if request.session_id == session_id =>
                {
                    demand
                        .system_info_details
                        .push(SystemInfoDetailSubscription {
                            slot_key: entry.key().clone(),
                            connection_id: entry.value().connection_id.clone(),
                            session_id: request.session_id.clone(),
                            generation: request.generation,
                            interval_ms: request.interval_ms.unwrap_or(5_000).max(250),
                        });
                }
                RealtimeSubscribeRequest::ProcessManagerDetail(request)
                    if request.session_id == session_id =>
                {
                    demand.process_details.push(ProcessDetailSubscription {
                        slot_key: entry.key().clone(),
                        connection_id: entry.value().connection_id.clone(),
                        session_id: request.session_id.clone(),
                        generation: request.generation,
                        interval_ms: request.interval_ms.unwrap_or(5_000).max(250),
                        query: request.query.clone().unwrap_or_default(),
                        sort_key: request
                            .sort_key
                            .clone()
                            .unwrap_or_else(|| "cpu".to_string()),
                        sort_direction: request
                            .sort_direction
                            .clone()
                            .unwrap_or_else(|| "desc".to_string()),
                        status_filter: request
                            .status_filter
                            .clone()
                            .unwrap_or_else(|| "all".to_string()),
                        page: request.page.unwrap_or(1).max(1),
                        page_size: request.page_size.unwrap_or(20).max(1),
                        include_ports_for_current_page: request
                            .include_ports_for_current_page
                            .unwrap_or(true),
                    });
                }
                _ => {}
            }
        }

        demand
    }

    async fn sample_and_dispatch_monitor(
        &self,
        session_id: &str,
        demand: &SessionMonitorDemand,
    ) -> Result<()> {
        let started = Instant::now();
        let remote_exec = self.registry.remote_exec(session_id)?;
        let mut system_snapshot: Option<SystemInfoSnapshot> = None;
        let mut processes: Option<Vec<ProcessInfo>> = None;

        if !demand.summaries.is_empty() || !demand.system_info_details.is_empty() {
            system_snapshot = Some(
                self.monitor
                    .get_remote_system_info(remote_exec.as_ref(), session_id)
                    .await?,
            );
        }

        if !demand.summaries.is_empty() || !demand.process_details.is_empty() {
            processes = Some(
                self.monitor
                    .get_remote_process_list_basic(remote_exec.as_ref(), session_id)
                    .await?,
            );
        }

        if let (Some(snapshot), Some(processes)) = (&system_snapshot, &processes) {
            let summary = build_monitor_summary(snapshot, processes);
            for subscription in &demand.summaries {
                if self.subscription_is_current(
                    &subscription.slot_key,
                    &subscription.connection_id,
                    &subscription.session_id,
                    subscription.generation,
                ) {
                    self.send_to_connection(
                        &subscription.connection_id,
                        RealtimeServerMessage::MonitorSummary {
                            slot_id: SLOT_WORKSPACE_SUMMARY.to_string(),
                            session_id: subscription.session_id.clone(),
                            generation: subscription.generation,
                            snapshot: summary.clone(),
                        },
                    );
                }
            }
        }

        if let Some(snapshot) = &system_snapshot {
            for subscription in &demand.system_info_details {
                if self.subscription_is_current(
                    &subscription.slot_key,
                    &subscription.connection_id,
                    &subscription.session_id,
                    subscription.generation,
                ) {
                    self.send_to_connection(
                        &subscription.connection_id,
                        RealtimeServerMessage::MonitorSystemInfoDetail {
                            slot_id: SLOT_SYSTEM_INFO_DETAIL.to_string(),
                            session_id: subscription.session_id.clone(),
                            generation: subscription.generation,
                            snapshot: snapshot.clone(),
                        },
                    );
                }
            }
        }

        if let Some(processes) = &processes {
            let detailed_processes = if demand
                .process_details
                .iter()
                .any(|subscription| !subscription.query.trim().is_empty())
            {
                let pids = processes
                    .iter()
                    .map(|process| process.pid)
                    .collect::<Vec<_>>();
                let ports = self
                    .monitor
                    .get_remote_process_ports_for_pids(remote_exec.as_ref(), session_id, &pids)
                    .await?;
                Some(
                    processes
                        .iter()
                        .cloned()
                        .map(|mut process| {
                            process.ports = ports.get(&process.pid).cloned().unwrap_or_default();
                            process
                        })
                        .collect::<Vec<_>>(),
                )
            } else {
                None
            };

            for subscription in &demand.process_details {
                let source = detailed_processes
                    .as_deref()
                    .unwrap_or(processes.as_slice());
                let mut page = build_process_detail_page(source, subscription);
                if subscription.include_ports_for_current_page && !page.rows.is_empty() {
                    let need_ports = page.rows.iter().any(|row| row.ports.is_empty());
                    if need_ports {
                        let pids = page.rows.iter().map(|item| item.pid).collect::<Vec<_>>();
                        let ports = self
                            .monitor
                            .get_remote_process_ports_for_pids(
                                remote_exec.as_ref(),
                                session_id,
                                &pids,
                            )
                            .await?;
                        for row in &mut page.rows {
                            row.ports = ports.get(&row.pid).cloned().unwrap_or_default();
                        }
                    }
                } else if !subscription.include_ports_for_current_page {
                    for row in &mut page.rows {
                        row.ports.clear();
                    }
                }

                if self.subscription_is_current(
                    &subscription.slot_key,
                    &subscription.connection_id,
                    &subscription.session_id,
                    subscription.generation,
                ) {
                    self.send_to_connection(
                        &subscription.connection_id,
                        RealtimeServerMessage::MonitorProcessDetail {
                            slot_id: SLOT_PROCESS_MANAGER_DETAIL.to_string(),
                            session_id: subscription.session_id.clone(),
                            generation: subscription.generation,
                            page,
                        },
                    );
                }
            }
        }

        log::debug!(
            "[realtime-monitor] dispatch session_id={} duration_ms={} fetched_system={} fetched_processes={} process_count={} summary_targets={} system_targets={} process_targets={}",
            session_id,
            started.elapsed().as_millis(),
            system_snapshot.is_some(),
            processes.is_some(),
            processes.as_ref().map_or(0, Vec::len),
            demand.summaries.len(),
            demand.system_info_details.len(),
            demand.process_details.len()
        );

        Ok(())
    }

    fn subscription_is_current(
        &self,
        slot_key: &str,
        connection_id: &str,
        session_id: &str,
        generation: u64,
    ) -> bool {
        self.subscriptions.get(slot_key).is_some_and(|entry| {
            entry.connection_id == connection_id
                && entry.request.session_id() == session_id
                && entry.request.generation() == generation
        })
    }

    fn send_terminal_event_to_slots(&self, session_id: &str, payload: &TerminalEventPayload) {
        for entry in &*self.subscriptions {
            let slot = &entry.value().request;
            if let RealtimeSubscribeRequest::ActiveTerminalView {
                session_id: target_session_id,
                ..
            } = slot
            {
                if target_session_id == session_id {
                    self.send_to_connection(
                        &entry.value().connection_id,
                        RealtimeServerMessage::TerminalEvent {
                            session_id: payload.session_id.clone(),
                            kind: payload.kind.clone(),
                            data: payload.data.clone(),
                            seq: payload.seq,
                        },
                    );
                }
            }
        }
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
            for connection in &*self.connections {
                let _ = connection
                    .value()
                    .sender
                    .send(RealtimeServerMessage::SessionStatus {
                        session_id: session_id.to_string(),
                        status: status.clone(),
                        detail: detail.clone(),
                    });
            }
        }
    }

    fn send_to_connection(&self, connection_id: &str, message: RealtimeServerMessage) {
        if let Some(connection) = self.connections.get(connection_id) {
            let _ = connection.sender.send(message);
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

fn ai_chunk_run_id(chunk: &ChatChunk) -> &str {
    match chunk {
        ChatChunk::Chunk { run_id, .. }
        | ChatChunk::Done { run_id }
        | ChatChunk::Error { run_id, .. }
        | ChatChunk::Canceled { run_id } => run_id,
    }
}
