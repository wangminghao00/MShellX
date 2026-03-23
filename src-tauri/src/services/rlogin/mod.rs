use std::sync::Arc;

use dashmap::DashMap;
use tokio::io::AsyncWriteExt;
use tokio::sync::{mpsc, Mutex};

use crate::errors::{AppError, Result};
use crate::infrastructure::runtime_events::RuntimeEventService;
use crate::protocols::shared::desktop::DesktopProxyOptions;
use crate::protocols::shared::terminal::{
    publish_terminal_connected, run_tcp_terminal_loop, TcpTerminalInputEvent,
    TcpTerminalReadOutcome,
};
use crate::services::proxy::connect_tcp_async;
use crate::utils;

#[derive(Debug, Clone)]
pub struct RloginSessionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone)]
struct RloginSessionState {
    info: RloginSessionInfo,
    username: String,
    proxy: Option<DesktopProxyOptions>,
    input_tx: mpsc::UnboundedSender<TcpTerminalInputEvent>,
}

#[derive(Debug, Clone)]
pub struct RloginClient {
    event_publisher: RuntimeEventService,
    sessions: Arc<DashMap<String, RloginSessionState>>,
}

impl RloginClient {
    pub fn new(event_publisher: RuntimeEventService) -> Self {
        Self {
            event_publisher,
            sessions: Arc::new(DashMap::new()),
        }
    }

    pub async fn connect(
        &self,
        host: &str,
        port: u16,
        username: &str,
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<RloginSessionInfo> {
        self.connect_with_session_id(utils::generate_id(), host, port, username, proxy)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        session_id: String,
        host: &str,
        port: u16,
        username: &str,
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<RloginSessionInfo> {
        let stream = connect_tcp_async(
            host,
            port,
            proxy.as_ref(),
            std::time::Duration::from_secs(10),
        )
        .await?;

        let (reader, writer) = stream.into_split();
        let writer = Arc::new(Mutex::new(writer));

        let (input_tx, input_rx) = mpsc::unbounded_channel();
        let info = RloginSessionInfo {
            session_id: session_id.clone(),
            host: host.to_string(),
            port,
        };

        self.sessions.insert(
            session_id.clone(),
            RloginSessionState {
                info: info.clone(),
                username: username.to_string(),
                proxy,
                input_tx,
            },
        );

        let hello = build_rlogin_handshake(username);
        {
            let mut locked = writer.lock().await;
            locked.write_all(&hello).await.map_err(|error| {
                AppError::Other(format!("Rlogin handshake write failed: {error}"))
            })?;
        }

        publish_terminal_connected(&self.event_publisher, &session_id);

        let event_publisher = self.event_publisher.clone();
        let sessions = self.sessions.clone();
        let session_id_for_task = session_id.clone();
        tokio::spawn(run_tcp_terminal_loop(
            session_id_for_task,
            reader,
            writer,
            input_rx,
            event_publisher,
            "rlogin",
            parse_rlogin_frame,
            move |id| {
                sessions.remove(id);
            },
        ));

        Ok(info)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        session
            .input_tx
            .send(TcpTerminalInputEvent::Write(data.as_bytes().to_vec()))
            .map_err(|_| AppError::Other("Send rlogin write failed".to_string()))
    }

    pub fn disconnect(&self, session_id: &str) -> Result<()> {
        let session = self
            .sessions
            .remove(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        session
            .1
            .input_tx
            .send(TcpTerminalInputEvent::Close)
            .map_err(|_| AppError::Other("Send rlogin close failed".to_string()))
    }

    pub fn shutdown_all(&self) {
        let session_ids = self
            .sessions
            .iter()
            .map(|entry| entry.key().clone())
            .collect::<Vec<_>>();
        for session_id in session_ids {
            let _ = self.disconnect(&session_id);
        }
    }

    #[must_use]
    pub fn has_session(&self, session_id: &str) -> bool {
        self.sessions.contains_key(session_id)
    }

    pub fn check_connection(&self, session_id: &str) -> Result<bool> {
        Ok(self.has_session(session_id))
    }

    pub async fn reconnect(&self, session_id: &str) -> Result<String> {
        let session = self
            .sessions
            .get(session_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let host = session.info.host;
        let port = session.info.port;
        let username = session.username;
        let proxy = session.proxy;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id(session_id.to_string(), &host, port, &username, proxy)
            .await
            .map(|info| info.session_id)
    }
}

fn build_rlogin_handshake(username: &str) -> Vec<u8> {
    let mut hello = Vec::new();
    hello.push(0);
    hello.extend_from_slice(username.as_bytes());
    hello.push(0);
    hello.extend_from_slice(username.as_bytes());
    hello.push(0);
    hello.extend_from_slice(b"xterm/utf-8");
    hello.push(0);
    hello
}

fn parse_rlogin_frame(data: &[u8]) -> TcpTerminalReadOutcome {
    TcpTerminalReadOutcome {
        output: String::from_utf8_lossy(data).to_string(),
        reply: Vec::new(),
    }
}



