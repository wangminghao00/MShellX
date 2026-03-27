use std::sync::{Arc, RwLock};
use std::time::Instant;

use dashmap::DashMap;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tokio::net::TcpListener;
use tokio::sync::{mpsc, Mutex as AsyncMutex};
use tokio::time::{timeout, Duration};
use tokio_tungstenite::{accept_async, tungstenite::Message};

use crate::application::DesktopSessionsApplicationService;
use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopPerformanceProfile, DesktopViewerControlEventV2};
use crate::types::{
    DesktopBandwidthMode, DesktopBandwidthModeRequest, DesktopClipboardRequest,
    DesktopDisplayPauseRequest, DesktopKeyRequest, DesktopPointerRequest, DesktopProfileRequest,
    DesktopRefreshRequest, DesktopTargetFpsRequest, DesktopViewerStatsRequest,
};
use crate::utils;

use super::{DesktopRealtimeOutboundMessage, DesktopWebSocketRuntimeConfig};

const DESKTOP_WS_AUTH_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone)]
struct DesktopRealtimeRuntime {
    url: String,
    token: String,
}

#[derive(Debug, Clone)]
struct DesktopRealtimeConnection {
    session_id: String,
    sender: mpsc::UnboundedSender<DesktopSocketOutbound>,
}

#[derive(Debug)]
enum DesktopSocketOutbound {
    Text(DesktopSocketServerMessage),
    Close,
}

#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum DesktopSocketServerMessage {
    Auth { ok: bool, session_id: String },
    Control { event: DesktopViewerControlEventV2 },
    Error { message: String },
    Pong { ts: u64 },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum DesktopSocketClientMessage {
    Auth {
        token: String,
        window_id: String,
        session_id: String,
    },
    Pointer {
        x: u16,
        y: u16,
        buttons: u8,
    },
    Key {
        key: String,
        down: bool,
    },
    Clipboard {
        text: Option<String>,
    },
    Refresh {
        full: Option<bool>,
    },
    Pause {
        paused: bool,
    },
    Profile {
        profile: DesktopPerformanceProfile,
    },
    TargetFps {
        target_fps: u16,
    },
    Bandwidth {
        bandwidth_mode: DesktopBandwidthMode,
        bandwidth_limit_kib: Option<u32>,
    },
    ViewerMetrics {
        queued_records: u32,
        dropped_records: u64,
        renderer_backend: Option<String>,
    },
    Close,
    Ping {
        ts: u64,
    },
}

#[derive(Debug, Clone)]
pub struct DesktopWebSocketService {
    app: Arc<RwLock<Option<AppHandle>>>,
    desktop_sessions: DesktopSessionsApplicationService,
    runtime: Arc<AsyncMutex<Option<DesktopRealtimeRuntime>>>,
    connections: Arc<DashMap<String, DesktopRealtimeConnection>>,
    session_connections: Arc<DashMap<String, String>>,
}

impl DesktopWebSocketService {
    #[must_use]
    pub fn new(desktop_sessions: DesktopSessionsApplicationService) -> Self {
        Self {
            app: Arc::new(RwLock::new(None)),
            desktop_sessions,
            runtime: Arc::new(AsyncMutex::new(None)),
            connections: Arc::new(DashMap::new()),
            session_connections: Arc::new(DashMap::new()),
        }
    }

    pub fn bind_app_handle(&self, app: AppHandle) {
        if let Ok(mut guard) = self.app.write() {
            *guard = Some(app);
        }
    }

    fn app_handle(&self) -> Result<AppHandle> {
        self.app
            .read()
            .ok()
            .and_then(|guard| guard.clone())
            .ok_or_else(|| AppError::Other("Application handle is not bound".to_string()))
    }

    pub async fn get_config(
        &self,
        window_id: String,
        session_id: String,
    ) -> Result<DesktopWebSocketRuntimeConfig> {
        let runtime = self.ensure_server_started().await?;
        let _ = self.desktop_sessions.snapshot(&session_id).await?;
        Ok(DesktopWebSocketRuntimeConfig {
            transport: "desktop-websocket-binary".to_string(),
            url: runtime.url,
            token: runtime.token,
            window_id,
            session_id,
        })
    }

    async fn ensure_server_started(&self) -> Result<DesktopRealtimeRuntime> {
        let mut guard = self.runtime.lock().await;
        if let Some(runtime) = guard.as_ref() {
            return Ok(runtime.clone());
        }

        let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|error| {
            AppError::WebSocket(format!("Bind desktop websocket failed: {error}"))
        })?;
        let address = listener.local_addr().map_err(|error| {
            AppError::WebSocket(format!("Read desktop websocket addr failed: {error}"))
        })?;
        let token = utils::generate_id();
        let runtime = DesktopRealtimeRuntime {
            url: format!("ws://{address}/desktop"),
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
                            log::warn!("Desktop websocket connection failed: {}", error);
                        }
                    });
                }
                Err(error) => {
                    log::error!("Desktop websocket accept failed: {}", error);
                    break;
                }
            }
        }
    }

    async fn handle_connection(&self, stream: tokio::net::TcpStream, token: String) -> Result<()> {
        let request_id = utils::generate_id();
        let started_at = Instant::now();
        let websocket = accept_async(stream).await.map_err(|error| {
            AppError::WebSocket(format!("Accept desktop websocket failed: {error}"))
        })?;
        let (mut sink, mut stream) = websocket.split();
        let (socket_sender, mut socket_receiver) =
            mpsc::unbounded_channel::<DesktopSocketOutbound>();
        let (realtime_sender, mut realtime_receiver) =
            mpsc::unbounded_channel::<DesktopRealtimeOutboundMessage>();

        let writer = tokio::spawn(async move {
            loop {
                tokio::select! {
                    maybe_message = socket_receiver.recv() => {
                        let Some(message) = maybe_message else {
                            break;
                        };
                        let send_result = match message {
                            DesktopSocketOutbound::Text(payload) => {
                                match serde_json::to_string(&payload) {
                                    Ok(text) => sink.send(Message::Text(text.into())).await,
                                    Err(error) => {
                                        log::warn!("Serialize desktop websocket message failed: {}", error);
                                        continue;
                                    }
                                }
                            }
                            DesktopSocketOutbound::Close => sink.send(Message::Close(None)).await,
                        };
                        if send_result.is_err() {
                            break;
                        }
                    }
                    maybe_message = realtime_receiver.recv() => {
                        let Some(message) = maybe_message else {
                            break;
                        };
                        let send_result = match message {
                            DesktopRealtimeOutboundMessage::Control(event) => {
                                let payload = DesktopSocketServerMessage::Control { event };
                                match serde_json::to_string(&payload) {
                                    Ok(text) => sink.send(Message::Text(text.into())).await,
                                    Err(error) => {
                                        log::warn!("Serialize desktop realtime control event failed: {}", error);
                                        continue;
                                    }
                                }
                            }
                            DesktopRealtimeOutboundMessage::Binary(payload) => {
                                sink.send(Message::Binary(payload.into())).await
                            }
                            DesktopRealtimeOutboundMessage::Close => {
                                sink.send(Message::Close(None)).await
                            }
                        };
                        if send_result.is_err() {
                            break;
                        }
                    }
                }
            }
        });

        let auth_message = timeout(DESKTOP_WS_AUTH_TIMEOUT, stream.next())
            .await
            .map_err(|_| AppError::Auth("Desktop websocket auth timed out".to_string()))?
            .ok_or_else(|| AppError::Auth("Desktop websocket closed before auth".to_string()))?
            .map_err(|error| {
                AppError::WebSocket(format!("Read desktop auth frame failed: {error}"))
            })?;

        let auth_payload = match auth_message {
            Message::Text(text) => text,
            _ => {
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Error {
                        message: "Desktop websocket auth expects a JSON text frame".to_string(),
                    },
                ));
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Auth {
                        ok: false,
                        session_id: String::new(),
                    },
                ));
                writer.abort();
                return Err(AppError::Auth(
                    "Desktop websocket auth expects text frame".to_string(),
                ));
            }
        };

        let auth = match serde_json::from_str::<DesktopSocketClientMessage>(&auth_payload) {
            Ok(DesktopSocketClientMessage::Auth {
                token,
                window_id,
                session_id,
            }) => (token, window_id, session_id),
            Ok(_) => {
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Error {
                        message: "Desktop websocket auth must be the first frame".to_string(),
                    },
                ));
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Auth {
                        ok: false,
                        session_id: String::new(),
                    },
                ));
                writer.abort();
                return Err(AppError::Auth(
                    "Desktop websocket auth must be the first frame".to_string(),
                ));
            }
            Err(error) => {
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Error {
                        message: format!("Invalid desktop auth payload: {error}"),
                    },
                ));
                let _ = socket_sender.send(DesktopSocketOutbound::Text(
                    DesktopSocketServerMessage::Auth {
                        ok: false,
                        session_id: String::new(),
                    },
                ));
                writer.abort();
                return Err(AppError::Auth("Invalid desktop auth payload".to_string()));
            }
        };

        let (auth_token, window_id, session_id) = auth;
        if auth_token != token {
            let _ = socket_sender.send(DesktopSocketOutbound::Text(
                DesktopSocketServerMessage::Auth {
                    ok: false,
                    session_id,
                },
            ));
            writer.abort();
            return Err(AppError::Auth("Desktop websocket auth failed".to_string()));
        }

        let connection_id = utils::generate_id();
        self.connections.insert(
            connection_id.clone(),
            DesktopRealtimeConnection {
                session_id: session_id.clone(),
                sender: socket_sender.clone(),
            },
        );

        let previous_connection = self
            .session_connections
            .insert(session_id.clone(), connection_id.clone());
        if let Some(previous_connection_id) = previous_connection {
            if previous_connection_id != connection_id {
                if let Some((_, previous)) = self.connections.remove(&previous_connection_id) {
                    let _ = previous.sender.send(DesktopSocketOutbound::Close);
                }
            }
        }

        if let Err(error) = self
            .desktop_sessions
            .attach_realtime_stream(&session_id, realtime_sender.clone())
            .await
        {
            self.cleanup_connection(&connection_id).await;
            let _ = socket_sender.send(DesktopSocketOutbound::Text(
                DesktopSocketServerMessage::Error {
                    message: error.to_string(),
                },
            ));
            let _ = socket_sender.send(DesktopSocketOutbound::Text(
                DesktopSocketServerMessage::Auth {
                    ok: false,
                    session_id: session_id.clone(),
                },
            ));
            writer.abort();
            return Err(error);
        }

        let _ = socket_sender.send(DesktopSocketOutbound::Text(
            DesktopSocketServerMessage::Auth {
                ok: true,
                session_id: session_id.clone(),
            },
        ));
        log::info!(
            "[desktop-ws] authenticated request_id={} connection_id={} window_id={} session_id={} duration_ms={}",
            request_id,
            connection_id,
            window_id,
            session_id,
            started_at.elapsed().as_millis()
        );

        while let Some(next) = stream.next().await {
            let message = next.map_err(|error| {
                AppError::WebSocket(format!("Read desktop websocket frame failed: {error}"))
            })?;
            match message {
                Message::Text(text) => {
                    self.handle_client_message(&session_id, &text).await?;
                }
                Message::Ping(bytes) => {
                    let payload = String::from_utf8_lossy(&bytes).to_string();
                    let ts = payload.parse::<u64>().unwrap_or_default();
                    let _ = socket_sender.send(DesktopSocketOutbound::Text(
                        DesktopSocketServerMessage::Pong { ts },
                    ));
                }
                Message::Close(_) => break,
                _ => {}
            }
        }

        writer.abort();
        self.cleanup_connection(&connection_id).await;
        Ok(())
    }

    async fn handle_client_message(&self, session_id: &str, payload: &str) -> Result<()> {
        let message =
            serde_json::from_str::<DesktopSocketClientMessage>(payload).map_err(|error| {
                AppError::WebSocket(format!("Invalid desktop websocket frame: {error}"))
            })?;
        let app_handle = self.app_handle()?;
        match message {
            DesktopSocketClientMessage::Auth { .. } => {}
            DesktopSocketClientMessage::Pointer { x, y, buttons } => {
                self.desktop_sessions
                    .send_pointer(
                        &app_handle,
                        DesktopPointerRequest {
                            session_id: session_id.to_string(),
                            x,
                            y,
                            buttons,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Key { key, down } => {
                self.desktop_sessions
                    .send_key(
                        &app_handle,
                        DesktopKeyRequest {
                            session_id: session_id.to_string(),
                            key,
                            down,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Clipboard { text } => {
                self.desktop_sessions
                    .set_clipboard(
                        &app_handle,
                        DesktopClipboardRequest {
                            session_id: session_id.to_string(),
                            text,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Refresh { full } => {
                self.desktop_sessions
                    .refresh(
                        &app_handle,
                        DesktopRefreshRequest {
                            session_id: session_id.to_string(),
                            full,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Pause { paused } => {
                self.desktop_sessions
                    .set_display_paused(
                        &app_handle,
                        DesktopDisplayPauseRequest {
                            session_id: session_id.to_string(),
                            paused,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Profile { profile } => {
                self.desktop_sessions
                    .set_profile(DesktopProfileRequest {
                        session_id: session_id.to_string(),
                        profile,
                    })
                    .await?;
            }
            DesktopSocketClientMessage::TargetFps { target_fps } => {
                self.desktop_sessions
                    .set_target_fps(
                        &app_handle,
                        DesktopTargetFpsRequest {
                            session_id: session_id.to_string(),
                            target_fps,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::Bandwidth {
                bandwidth_mode,
                bandwidth_limit_kib,
            } => {
                self.desktop_sessions
                    .configure_bandwidth(
                        &app_handle,
                        DesktopBandwidthModeRequest {
                            session_id: session_id.to_string(),
                            bandwidth_mode,
                            bandwidth_limit_kib,
                        },
                    )
                    .await?;
            }
            DesktopSocketClientMessage::ViewerMetrics {
                queued_records,
                dropped_records,
                renderer_backend,
            } => {
                self.desktop_sessions
                    .report_viewer_stats(DesktopViewerStatsRequest {
                        session_id: session_id.to_string(),
                        queued_records,
                        dropped_records,
                        renderer_backend,
                    })
                    .await?;
            }
            DesktopSocketClientMessage::Close => {
                self.desktop_sessions
                    .detach_realtime_stream(session_id)
                    .await?;
            }
            DesktopSocketClientMessage::Ping { ts } => {
                if let Some(connection_id) = self
                    .session_connections
                    .get(session_id)
                    .map(|entry| entry.value().clone())
                {
                    self.send_to_connection(
                        &connection_id,
                        DesktopSocketOutbound::Text(DesktopSocketServerMessage::Pong { ts }),
                    );
                }
            }
        }
        Ok(())
    }

    fn send_to_connection(&self, connection_id: &str, message: DesktopSocketOutbound) {
        if let Some(connection) = self.connections.get(connection_id) {
            let _ = connection.sender.send(message);
        }
    }

    async fn cleanup_connection(&self, connection_id: &str) {
        let Some((_, connection)) = self.connections.remove(connection_id) else {
            return;
        };

        let should_detach = self
            .session_connections
            .get(&connection.session_id)
            .is_some_and(|entry| entry.value() == connection_id);
        if should_detach {
            self.session_connections.remove(&connection.session_id);
            let _ = self
                .desktop_sessions
                .detach_realtime_stream(&connection.session_id)
                .await;
        }
    }
}
