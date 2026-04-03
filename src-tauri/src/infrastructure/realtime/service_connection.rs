use std::collections::HashSet;
use std::time::Instant;

use futures_util::{SinkExt, StreamExt};
use tokio::net::TcpListener;
use tokio::sync::mpsc;
use tokio::time::timeout;
use tokio_tungstenite::{accept_async, tungstenite::Message};

use super::service_helpers::{build_slot_key, window_id_from_slot_key};
use super::service_protocol::{
    RealtimeClientMessage, RealtimeConnection, RealtimeMonitorDetailRequest, RealtimeServerMessage,
    RealtimeServerRuntime, RealtimeSubscribeRequest, WS_AUTH_TIMEOUT,
};
use super::WebSocketService;
use crate::errors::{AppError, Result};
use crate::utils;

impl WebSocketService {
    pub(super) async fn ensure_server_started(&self) -> Result<RealtimeServerRuntime> {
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

    pub(super) async fn accept_loop(&self, listener: TcpListener, token: String) {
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

    pub(super) async fn handle_connection(
        &self,
        stream: tokio::net::TcpStream,
        token: String,
    ) -> Result<()> {
        let request_id = utils::generate_id();
        let peer = describe_realtime_peer(&stream);
        let started_at = Instant::now();
        log::info!(
            "[realtime-conn] start request_id={} peer={}",
            request_id,
            peer
        );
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
                log::warn!(
                    "[realtime-conn] finish request_id={} duration_ms={} outcome=auth-error reason=text-frame-required",
                    request_id,
                    started_at.elapsed().as_millis()
                );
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
                log::warn!(
                    "[realtime-conn] finish request_id={} duration_ms={} outcome=auth-error reason=auth-not-first-frame",
                    request_id,
                    started_at.elapsed().as_millis()
                );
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
                log::warn!(
                    "[realtime-conn] finish request_id={} duration_ms={} outcome=auth-error reason=invalid-auth-payload",
                    request_id,
                    started_at.elapsed().as_millis()
                );
                return Err(AppError::Auth("Invalid realtime auth payload".to_string()));
            }
        };

        if auth.token != token {
            let _ = sender.send(RealtimeServerMessage::Auth { ok: false });
            let _ = sender.send(RealtimeServerMessage::Error {
                message: "Realtime websocket auth failed".to_string(),
            });
            writer.abort();
            log::warn!(
                "[realtime-conn] finish request_id={} duration_ms={} outcome=auth-error reason=token-mismatch window_id={}",
                request_id,
                started_at.elapsed().as_millis(),
                auth.window_id
            );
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
        log::info!(
            "[realtime-conn] authenticated request_id={} connection_id={} window_id={} duration_ms={}",
            request_id,
            connection_id,
            auth.window_id,
            started_at.elapsed().as_millis()
        );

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
        log::info!(
            "[realtime-conn] closed request_id={} connection_id={} window_id={} duration_ms={}",
            request_id,
            connection_id,
            auth.window_id,
            started_at.elapsed().as_millis()
        );
        Ok(())
    }

    pub(super) async fn handle_client_message(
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

    pub(super) async fn handle_subscribe(
        &self,
        connection_id: &str,
        window_id: &str,
        request: RealtimeSubscribeRequest,
    ) -> Result<()> {
        let slot_key = build_slot_key(window_id, request.slot_id());
        let slot_id = request.slot_id().to_string();
        let session_id = request.session_id().to_string();
        let subscription_kind = describe_subscription_request(&request);
        let old_session_id = self
            .subscriptions
            .get(&slot_key)
            .map(|entry| entry.request.session_id().to_string());

        self.subscriptions.insert(
            slot_key.clone(),
            super::service_protocol::SubscriptionState {
                connection_id: connection_id.to_string(),
                request: request.clone(),
            },
        );

        self.send_to_connection(
            connection_id,
            RealtimeServerMessage::Subscribed {
                slot_id,
                session_id: session_id.clone(),
                generation: request.generation(),
            },
        );
        log::info!(
            "[realtime-sub] subscribe connection_id={} window_id={} slot_id={} session_id={} kind={}",
            connection_id,
            window_id,
            request.slot_id(),
            session_id,
            subscription_kind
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
            RealtimeSubscribeRequest::SchedulerEvents { .. } => {}
            RealtimeSubscribeRequest::AiRunStream { session_id, generation } => {
                if let Some(snapshot) = self.get_ai_run_snapshot(session_id) {
                    self.send_to_connection(
                        connection_id,
                        RealtimeServerMessage::AiRunSnapshot {
                            slot_id: request.slot_id().to_string(),
                            session_id: session_id.clone(),
                            generation: *generation,
                            snapshot,
                        },
                    );
                }
            }
        }

        Ok(())
    }

    pub(super) async fn handle_unsubscribe(&self, window_id: &str, slot_id: &str) -> Result<()> {
        let slot_key = build_slot_key(window_id, slot_id);
        let removed = self.subscriptions.remove(&slot_key);
        if let Some((_, subscription)) = removed {
            let session_id = subscription.request.session_id().to_string();
            let subscription_kind = describe_subscription_request(&subscription.request);
            if let RealtimeSubscribeRequest::ActiveTerminalView { session_id, .. } =
                &subscription.request
            {
                self.release_terminal_view_owner(
                    session_id,
                    &subscription.connection_id,
                    window_id,
                );
            }
            self.send_to_connection(
                &subscription.connection_id,
                RealtimeServerMessage::Unsubscribed {
                    slot_id: slot_id.to_string(),
                },
            );
            log::info!(
                "[realtime-sub] unsubscribe connection_id={} window_id={} slot_id={} session_id={} kind={}",
                subscription.connection_id,
                window_id,
                slot_id,
                session_id,
                subscription_kind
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

    pub(super) async fn cleanup_connection(&self, connection_id: &str) {
        self.connections.remove(connection_id);
        let removed = self
            .subscriptions
            .iter()
            .filter(|entry| entry.value().connection_id == connection_id)
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();
        let removed_count = removed.len();

        let mut sessions_to_notify = HashSet::new();
        for key in removed {
            if let Some((_, subscription)) = self.subscriptions.remove(&key) {
                if let RealtimeSubscribeRequest::ActiveTerminalView { session_id, .. } =
                    &subscription.request
                {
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

        let notify_count = sessions_to_notify.len();
        for session_id in sessions_to_notify {
            self.notify_supervisor(&session_id).await;
        }
        log::info!(
            "[realtime-conn] cleanup connection_id={} removed_slots={} notify_sessions={}",
            connection_id,
            removed_count,
            notify_count
        );
    }

    pub(super) fn assign_terminal_view_owner(
        &self,
        session_id: &str,
        connection_id: &str,
        window_id: &str,
    ) {
        self.terminal_view_owners.insert(
            session_id.to_string(),
            super::service_protocol::TerminalViewOwner {
                connection_id: connection_id.to_string(),
                window_id: window_id.to_string(),
            },
        );
    }

    pub(super) fn release_terminal_view_owner(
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

    pub(super) fn ensure_terminal_view_owner(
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
}

fn describe_realtime_peer(stream: &tokio::net::TcpStream) -> String {
    stream
        .peer_addr()
        .map(|addr| addr.to_string())
        .unwrap_or_else(|_| "unknown".to_string())
}

fn describe_subscription_request(request: &RealtimeSubscribeRequest) -> &'static str {
    match request {
        RealtimeSubscribeRequest::ActiveTerminalView { .. } => "active-terminal-view",
        RealtimeSubscribeRequest::WorkspaceSummary { .. } => "workspace-summary",
        RealtimeSubscribeRequest::SystemInfoDetail(_) => "system-info-detail",
        RealtimeSubscribeRequest::ProcessManagerDetail(_) => "process-manager-detail",
        RealtimeSubscribeRequest::SchedulerEvents { .. } => "scheduler-events",
        RealtimeSubscribeRequest::AiRunStream { .. } => "ai-run-stream",
    }
}
