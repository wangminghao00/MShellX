use std::collections::{HashSet, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::RwLock;
use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tokio::net::TcpListener;
use tokio::sync::{mpsc, watch, Mutex as AsyncMutex};
use tokio::time::{sleep, timeout, Duration};
use tokio_tungstenite::{accept_async, tungstenite::Message};

use crate::core::runtime_session::RuntimeSessionRegistry;
use crate::core::terminal::{TerminalEventPayload, TerminalEventSnapshot};
use crate::errors::{AppError, Result};
use crate::infrastructure::events::{
    bind_event_publisher, publish_system_topic as publish_shared_system_topic, SystemTopic,
};
use crate::infrastructure::monitoring::build_monitor_summary;
use crate::infrastructure::monitoring::SystemMonitor;
use crate::types::{ProcessDetailPage, ProcessDetailStats, ProcessInfo, SystemInfoSnapshot};
use crate::utils;

use super::config::WebSocketRuntimeConfig;

const WS_AUTH_TIMEOUT: Duration = Duration::from_secs(5);

const SLOT_ACTIVE_TERMINAL_VIEW: &str = "active-terminal-view";
const SLOT_WORKSPACE_SUMMARY: &str = "workspace-summary";
const SLOT_SYSTEM_INFO_DETAIL: &str = "system-info-detail";
const SLOT_PROCESS_MANAGER_DETAIL: &str = "process-manager-detail";
const TERMINAL_HISTORY_LINE_LIMIT: usize = 500;

#[derive(Debug, Clone)]
struct RealtimeConnection {
    sender: mpsc::UnboundedSender<RealtimeServerMessage>,
}

#[derive(Debug, Clone)]
struct RealtimeServerRuntime {
    url: String,
    token: String,
}

#[derive(Debug, Clone)]
struct BufferedTerminalEntry {
    payload: TerminalEventPayload,
    line_count: usize,
}

#[derive(Debug, Default)]
struct TerminalHistoryState {
    entries: VecDeque<BufferedTerminalEntry>,
    line_count: usize,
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
struct SessionSupervisorHandle {
    wake_tx: watch::Sender<u64>,
}

#[derive(Debug, Clone)]
struct SummarySubscription {
    slot_key: String,
    connection_id: String,
    session_id: String,
    generation: u64,
    interval_ms: u64,
}

#[derive(Debug, Clone)]
struct SystemInfoDetailSubscription {
    slot_key: String,
    connection_id: String,
    session_id: String,
    generation: u64,
    interval_ms: u64,
}

#[derive(Debug, Clone)]
struct ProcessDetailSubscription {
    slot_key: String,
    connection_id: String,
    session_id: String,
    generation: u64,
    interval_ms: u64,
    query: String,
    sort_key: String,
    sort_direction: String,
    status_filter: String,
    page: u32,
    page_size: u32,
    include_ports_for_current_page: bool,
}

#[derive(Debug, Default, Clone)]
struct SessionMonitorDemand {
    summaries: Vec<SummarySubscription>,
    system_info_details: Vec<SystemInfoDetailSubscription>,
    process_details: Vec<ProcessDetailSubscription>,
}

impl SessionMonitorDemand {
    fn is_empty(&self) -> bool {
        self.summaries.is_empty()
            && self.system_info_details.is_empty()
            && self.process_details.is_empty()
    }

    fn min_interval_ms(&self) -> u64 {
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
struct SubscriptionState {
    connection_id: String,
    request: RealtimeSubscribeRequest,
}

#[derive(Debug, Clone)]
struct TerminalViewOwner {
    connection_id: String,
    window_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RealtimeAuthRequest {
    token: String,
    window_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RealtimeMonitorDetailRequest {
    session_id: String,
    generation: u64,
    interval_ms: Option<u64>,
    query: Option<String>,
    sort_key: Option<String>,
    sort_direction: Option<String>,
    status_filter: Option<String>,
    page: Option<u32>,
    page_size: Option<u32>,
    include_ports_for_current_page: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum RealtimeClientMessage {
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
enum RealtimeSubscribeRequest {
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
}

impl RealtimeSubscribeRequest {
    fn slot_id(&self) -> &'static str {
        match self {
            Self::ActiveTerminalView { .. } => SLOT_ACTIVE_TERMINAL_VIEW,
            Self::WorkspaceSummary { .. } => SLOT_WORKSPACE_SUMMARY,
            Self::SystemInfoDetail(_) => SLOT_SYSTEM_INFO_DETAIL,
            Self::ProcessManagerDetail(_) => SLOT_PROCESS_MANAGER_DETAIL,
        }
    }

    fn session_id(&self) -> &str {
        match self {
            Self::ActiveTerminalView { session_id, .. } => session_id,
            Self::WorkspaceSummary { session_id, .. } => session_id,
            Self::SystemInfoDetail(request) | Self::ProcessManagerDetail(request) => {
                &request.session_id
            }
        }
    }

    fn generation(&self) -> u64 {
        match self {
            Self::ActiveTerminalView { generation, .. } => *generation,
            Self::WorkspaceSummary { generation, .. } => *generation,
            Self::SystemInfoDetail(request) | Self::ProcessManagerDetail(request) => {
                request.generation
            }
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RealtimeUnsubscribeRequest {
    slot_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum RealtimeServerMessage {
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
    Pong {
        ts: u64,
    },
    Error {
        message: String,
    },
}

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

    async fn ensure_server_started(&self) -> Result<RealtimeServerRuntime> {
        let mut guard = self.runtime.lock().await;
        if let Some(runtime) = guard.as_ref() {
            return Ok(runtime.clone());
        }

        let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|error| {
            AppError::WebSocket(format!("Bind loopback websocket failed: {error}"))
        })?;
        let address = listener
            .local_addr()
            .map_err(|error| AppError::WebSocket(format!("Read websocket addr failed: {error}")))?;
        let token = utils::generate_id();
        let runtime = RealtimeServerRuntime {
            url: format!("ws://{address}/realtime"),
            token: token.clone(),
        };

        let service = self.clone();
        tokio::spawn(async move {
            service.accept_loop(listener, token).await;
        });

        *guard = Some(runtime.clone());
        Ok(runtime)
    }

    async fn accept_loop(&self, listener: TcpListener, token: String) {
        loop {
            match listener.accept().await {
                Ok((stream, _)) => {
                    let service = self.clone();
                    let token = token.clone();
                    tokio::spawn(async move {
                        if let Err(error) = service.handle_connection(stream, token).await {
                            log::warn!("Realtime websocket connection failed: {}", error);
                        }
                    });
                }
                Err(error) => {
                    log::error!("Realtime websocket accept failed: {}", error);
                    break;
                }
            }
        }
    }

    async fn handle_connection(&self, stream: tokio::net::TcpStream, token: String) -> Result<()> {
        let websocket = accept_async(stream)
            .await
            .map_err(|error| AppError::WebSocket(format!("Accept websocket failed: {error}")))?;
        let (mut sink, mut stream) = websocket.split();
        let (sender, mut receiver) = mpsc::unbounded_channel::<RealtimeServerMessage>();

        let writer = tokio::spawn(async move {
            while let Some(message) = receiver.recv().await {
                let payload = match serde_json::to_string(&message) {
                    Ok(payload) => payload,
                    Err(error) => {
                        log::warn!("Serialize realtime message failed: {}", error);
                        continue;
                    }
                };
                if sink.send(Message::Text(payload.into())).await.is_err() {
                    break;
                }
            }
        });

        let auth_message = timeout(WS_AUTH_TIMEOUT, stream.next())
            .await
            .map_err(|_| AppError::Auth("Realtime websocket auth timed out".to_string()))?
            .ok_or_else(|| AppError::Auth("Realtime websocket closed before auth".to_string()))?
            .map_err(|error| AppError::WebSocket(format!("Read auth frame failed: {error}")))?;
        let auth_payload = match auth_message {
            Message::Text(text) => text,
            _ => {
                let _ = sender.send(RealtimeServerMessage::Error {
                    message: "Realtime auth expects a JSON text frame".to_string(),
                });
                let _ = sender.send(RealtimeServerMessage::Auth { ok: false });
                writer.abort();
                return Err(AppError::Auth(
                    "Realtime auth expects text frame".to_string(),
                ));
            }
        };

        let auth = match serde_json::from_str::<RealtimeClientMessage>(&auth_payload) {
            Ok(RealtimeClientMessage::Auth(auth)) => auth,
            Ok(_) => {
                let _ = sender.send(RealtimeServerMessage::Error {
                    message: "Realtime auth must be the first frame".to_string(),
                });
                let _ = sender.send(RealtimeServerMessage::Auth { ok: false });
                writer.abort();
                return Err(AppError::Auth(
                    "Realtime auth must be the first frame".to_string(),
                ));
            }
            Err(error) => {
                let _ = sender.send(RealtimeServerMessage::Error {
                    message: format!("Invalid realtime auth payload: {error}"),
                });
                let _ = sender.send(RealtimeServerMessage::Auth { ok: false });
                writer.abort();
                return Err(AppError::Auth("Invalid realtime auth payload".to_string()));
            }
        };

        if auth.token != token {
            let _ = sender.send(RealtimeServerMessage::Auth { ok: false });
            let _ = sender.send(RealtimeServerMessage::Error {
                message: "Realtime websocket auth failed".to_string(),
            });
            writer.abort();
            return Err(AppError::Auth("Realtime websocket auth failed".to_string()));
        }

        let connection_id = utils::generate_id();
        self.connections.insert(
            connection_id.clone(),
            RealtimeConnection {
                sender: sender.clone(),
            },
        );
        let _ = sender.send(RealtimeServerMessage::Auth { ok: true });

        while let Some(next) = stream.next().await {
            let message = next.map_err(|error| {
                AppError::WebSocket(format!("Read websocket frame failed: {error}"))
            })?;
            match message {
                Message::Text(text) => {
                    self.handle_client_message(&connection_id, &auth.window_id, &text)
                        .await?;
                }
                Message::Ping(bytes) => {
                    let payload = String::from_utf8_lossy(&bytes).to_string();
                    let timestamp = payload.parse::<u64>().unwrap_or_default();
                    let _ = sender.send(RealtimeServerMessage::Pong { ts: timestamp });
                }
                Message::Close(_) => break,
                _ => {}
            }
        }

        writer.abort();
        self.cleanup_connection(&connection_id).await;
        Ok(())
    }

    pub fn broadcast_terminal_event(&self, session_id: &str, kind: &str, data: &str) {
        let payload = self.push_terminal_event(session_id, kind, data);
        self.history_buffer(session_id).push(&payload);
        self.send_terminal_event_to_slots(session_id, &payload);
        self.broadcast_session_status_if_needed(session_id, kind, data);
    }

    async fn handle_client_message(
        &self,
        connection_id: &str,
        window_id: &str,
        payload: &str,
    ) -> Result<()> {
        let message = serde_json::from_str::<RealtimeClientMessage>(payload)
            .map_err(|error| AppError::WebSocket(format!("Invalid realtime frame: {error}")))?;
        match message {
            RealtimeClientMessage::Auth(_) => {}
            RealtimeClientMessage::Subscribe(request) => {
                self.handle_subscribe(connection_id, window_id, request)
                    .await?;
            }
            RealtimeClientMessage::Unsubscribe(request) => {
                self.handle_unsubscribe(window_id, &request.slot_id).await?;
            }
            RealtimeClientMessage::TerminalWrite { session_id, data } => {
                if data.is_empty() {
                    return Ok(());
                }
                if !self.ensure_terminal_view_owner(&session_id, connection_id, window_id) {
                    self.send_to_connection(
                        connection_id,
                        RealtimeServerMessage::Error {
                            message: format!(
                                "Terminal session {session_id} is currently controlled by another window"
                            ),
                        },
                    );
                    return Ok(());
                }
                self.registry.terminal(&session_id)?.write(&data).await?;
            }
            RealtimeClientMessage::TerminalResize {
                session_id,
                rows,
                cols,
            } => {
                if !self.ensure_terminal_view_owner(&session_id, connection_id, window_id) {
                    self.send_to_connection(
                        connection_id,
                        RealtimeServerMessage::Error {
                            message: format!(
                                "Terminal session {session_id} is currently controlled by another window"
                            ),
                        },
                    );
                    return Ok(());
                }
                self.registry
                    .terminal(&session_id)?
                    .resize(rows, cols)
                    .await?;
            }
            RealtimeClientMessage::Ping { ts } => {
                self.send_to_connection(connection_id, RealtimeServerMessage::Pong { ts });
            }
        }
        Ok(())
    }

    async fn handle_subscribe(
        &self,
        connection_id: &str,
        window_id: &str,
        request: RealtimeSubscribeRequest,
    ) -> Result<()> {
        let slot_key = build_slot_key(window_id, request.slot_id());
        let slot_id = request.slot_id().to_string();
        let old_session_id = self
            .subscriptions
            .get(&slot_key)
            .map(|entry| entry.request.session_id().to_string());

        self.subscriptions.insert(
            slot_key.clone(),
            SubscriptionState {
                connection_id: connection_id.to_string(),
                request: request.clone(),
            },
        );

        self.send_to_connection(
            connection_id,
            RealtimeServerMessage::Subscribed {
                slot_id,
                session_id: request.session_id().to_string(),
                generation: request.generation(),
            },
        );

        match &request {
            RealtimeSubscribeRequest::ActiveTerminalView { session_id, .. } => {
                if let Some(previous_session_id) = old_session_id {
                    if previous_session_id != *session_id {
                        self.release_terminal_view_owner(
                            &previous_session_id,
                            connection_id,
                            window_id,
                        );
                    }
                }
                self.assign_terminal_view_owner(session_id, connection_id, window_id);
                let snapshot = match self.registry.terminal(session_id) {
                    Ok(terminal) => terminal.snapshot().await.unwrap_or_default(),
                    Err(_) => self.snapshot_buffer(session_id),
                };
                self.send_to_connection(
                    connection_id,
                    RealtimeServerMessage::TerminalSnapshot {
                        session_id: session_id.clone(),
                        events: snapshot.events,
                    },
                );
            }
            RealtimeSubscribeRequest::WorkspaceSummary { session_id, .. }
            | RealtimeSubscribeRequest::SystemInfoDetail(RealtimeMonitorDetailRequest {
                session_id,
                ..
            })
            | RealtimeSubscribeRequest::ProcessManagerDetail(RealtimeMonitorDetailRequest {
                session_id,
                ..
            }) => {
                if let Some(previous_session_id) = old_session_id {
                    if previous_session_id != *session_id {
                        self.notify_supervisor(&previous_session_id).await;
                    }
                }
                self.ensure_supervisor(session_id).await?;
                self.notify_supervisor(session_id).await;
            }
        }

        Ok(())
    }

    async fn handle_unsubscribe(&self, window_id: &str, slot_id: &str) -> Result<()> {
        let slot_key = build_slot_key(window_id, slot_id);
        let removed = self.subscriptions.remove(&slot_key);
        if let Some((_, subscription)) = removed {
            if let RealtimeSubscribeRequest::ActiveTerminalView { session_id, .. } = &subscription.request {
                self.release_terminal_view_owner(session_id, &subscription.connection_id, window_id);
            }
            self.send_to_connection(
                &subscription.connection_id,
                RealtimeServerMessage::Unsubscribed {
                    slot_id: slot_id.to_string(),
                },
            );
            if !matches!(
                subscription.request,
                RealtimeSubscribeRequest::ActiveTerminalView { .. }
            ) {
                self.notify_supervisor(subscription.request.session_id())
                    .await;
            }
        }
        Ok(())
    }

    async fn cleanup_connection(&self, connection_id: &str) {
        self.connections.remove(connection_id);
        let removed = self
            .subscriptions
            .iter()
            .filter(|entry| entry.value().connection_id == connection_id)
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();

        let mut sessions_to_notify = HashSet::new();
        for key in removed {
            if let Some((_, subscription)) = self.subscriptions.remove(&key) {
                if let RealtimeSubscribeRequest::ActiveTerminalView { session_id, .. } = &subscription.request {
                    self.release_terminal_view_owner(
                        session_id,
                        &subscription.connection_id,
                        window_id_from_slot_key(&key),
                    );
                }
                if !matches!(
                    subscription.request,
                    RealtimeSubscribeRequest::ActiveTerminalView { .. }
                ) {
                    sessions_to_notify.insert(subscription.request.session_id().to_string());
                }
            }
        }

        for session_id in sessions_to_notify {
            self.notify_supervisor(&session_id).await;
        }
    }

    fn assign_terminal_view_owner(&self, session_id: &str, connection_id: &str, window_id: &str) {
        self.terminal_view_owners.insert(
            session_id.to_string(),
            TerminalViewOwner {
                connection_id: connection_id.to_string(),
                window_id: window_id.to_string(),
            },
        );
    }

    fn release_terminal_view_owner(
        &self,
        session_id: &str,
        connection_id: &str,
        window_id: &str,
    ) {
        if self
            .terminal_view_owners
            .get(session_id)
            .is_some_and(|entry| {
                entry.connection_id == connection_id && entry.window_id == window_id
            })
        {
            self.terminal_view_owners.remove(session_id);
        }
    }

    fn ensure_terminal_view_owner(
        &self,
        session_id: &str,
        connection_id: &str,
        window_id: &str,
    ) -> bool {
        if let Some(entry) = self.terminal_view_owners.get(session_id) {
            return entry.connection_id == connection_id && entry.window_id == window_id;
        }
        self.assign_terminal_view_owner(session_id, connection_id, window_id);
        true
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
                break;
            }

            if let Err(error) = self.sample_and_dispatch_monitor(&session_id, &demand).await {
                log::warn!(
                    "Monitor supervisor sampling failed: session_id={}, error={}",
                    session_id,
                    error
                );
            }

            let delay = Duration::from_millis(demand.min_interval_ms());
            tokio::select! {
                _ = sleep(delay) => {}
                changed = wake_rx.changed() => {
                    if changed.is_err() {
                        self.session_supervisors.remove(&session_id);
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
                    .get_remote_process_list_basic(remote_exec.as_ref())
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
            for subscription in &demand.process_details {
                let mut page = build_process_detail_page(processes, subscription);
                if subscription.include_ports_for_current_page && !page.rows.is_empty() {
                    let pids = page.rows.iter().map(|item| item.pid).collect::<Vec<_>>();
                    let ports = self
                        .monitor
                        .get_remote_process_ports_for_pids(remote_exec.as_ref(), &pids)
                        .await?;
                    for row in &mut page.rows {
                        row.ports = ports.get(&row.pid).cloned().unwrap_or_default();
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

fn build_slot_key(window_id: &str, slot_id: &str) -> String {
    format!("{window_id}:{slot_id}")
}

fn window_id_from_slot_key(slot_key: &str) -> &str {
    slot_key
        .rsplit_once(':')
        .map(|(window_id, _)| window_id)
        .unwrap_or(slot_key)
}

fn count_terminal_history_lines(data: &str) -> usize {
    data.as_bytes()
        .iter()
        .filter(|byte| **byte == b'\n')
        .count()
}

fn build_process_detail_page(
    processes: &[ProcessInfo],
    subscription: &ProcessDetailSubscription,
) -> ProcessDetailPage {
    let normalized_query = subscription.query.trim().to_lowercase();
    let mut filtered = processes
        .iter()
        .filter(|process| match subscription.status_filter.as_str() {
            "all" | "" => true,
            filter => process.status.eq_ignore_ascii_case(filter),
        })
        .filter(|process| {
            if normalized_query.is_empty() {
                return true;
            }

            process.name.to_lowercase().contains(&normalized_query)
                || process.command.to_lowercase().contains(&normalized_query)
                || process.pid.to_string().contains(&normalized_query)
        })
        .cloned()
        .collect::<Vec<_>>();

    sort_processes(
        &mut filtered,
        &subscription.sort_key,
        &subscription.sort_direction,
    );

    let stats = build_process_detail_stats(&filtered);
    let total = filtered.len();
    let page_size = subscription.page_size.max(1) as usize;
    let total_pages = total.max(1).div_ceil(page_size);
    let page = subscription.page.max(1) as usize;
    let clamped_page = page.min(total_pages.max(1));
    let start = (clamped_page - 1) * page_size;
    let end = (start + page_size).min(total);
    let rows = if start >= total {
        Vec::new()
    } else {
        filtered[start..end]
            .iter()
            .cloned()
            .map(|mut row| {
                row.ports.clear();
                row
            })
            .collect()
    };

    ProcessDetailPage {
        page: clamped_page as u32,
        page_size: subscription.page_size.max(1),
        total,
        query: subscription.query.clone(),
        sort_key: subscription.sort_key.clone(),
        sort_direction: subscription.sort_direction.clone(),
        status_filter: subscription.status_filter.clone(),
        stats,
        rows,
    }
}

fn build_process_detail_stats(processes: &[ProcessInfo]) -> ProcessDetailStats {
    let total = processes.len();
    let running = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("running"))
        .count();
    let sleeping = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("sleeping"))
        .count();
    let zombie = processes
        .iter()
        .filter(|process| process.status.eq_ignore_ascii_case("zombie"))
        .count();
    let cpu_hot = processes
        .iter()
        .filter(|process| process.cpu_usage > 10.0)
        .count();
    let memory_heavy = processes
        .iter()
        .filter(|process| process.memory > 256 * 1024 * 1024)
        .count();
    let total_memory = processes.iter().map(|process| process.memory).sum::<u64>();
    let avg_cpu = if total == 0 {
        0.0
    } else {
        processes
            .iter()
            .map(|process| process.cpu_usage)
            .sum::<f32>()
            / total as f32
    };

    ProcessDetailStats {
        running,
        sleeping,
        zombie,
        cpu_hot,
        memory_heavy,
        avg_cpu,
        total_memory,
    }
}

fn sort_processes(processes: &mut [ProcessInfo], sort_key: &str, sort_direction: &str) {
    let descending = !sort_direction.eq_ignore_ascii_case("asc");
    processes.sort_by(|left, right| {
        let ordering = match sort_key {
            "memory" => left.memory.cmp(&right.memory),
            "pid" => left.pid.cmp(&right.pid),
            "name" => left.name.to_lowercase().cmp(&right.name.to_lowercase()),
            _ => left
                .cpu_usage
                .partial_cmp(&right.cpu_usage)
                .unwrap_or(std::cmp::Ordering::Equal),
        };
        if descending {
            ordering.reverse()
        } else {
            ordering
        }
    });
}
