use std::sync::Arc;

use dashmap::DashMap;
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
pub struct TelnetSessionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone)]
struct TelnetSessionState {
    info: TelnetSessionInfo,
    proxy: Option<DesktopProxyOptions>,
    input_tx: mpsc::UnboundedSender<TcpTerminalInputEvent>,
}

#[derive(Debug, Clone)]
pub struct TelnetClient {
    event_publisher: RuntimeEventService,
    sessions: Arc<DashMap<String, TelnetSessionState>>,
}

impl TelnetClient {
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
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<TelnetSessionInfo> {
        self.connect_with_session_id(utils::generate_id(), host, port, proxy)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        session_id: String,
        host: &str,
        port: u16,
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<TelnetSessionInfo> {
        publish_terminal_connected(&self.event_publisher, &session_id);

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
        let info = TelnetSessionInfo {
            session_id: session_id.clone(),
            host: host.to_string(),
            port,
        };
        self.sessions.insert(
            session_id.clone(),
            TelnetSessionState {
                info: info.clone(),
                proxy,
                input_tx,
            },
        );

        let event_publisher = self.event_publisher.clone();
        let sessions = self.sessions.clone();
        let session_id_for_task = session_id.clone();
        tokio::spawn(run_tcp_terminal_loop(
            session_id_for_task,
            reader,
            writer,
            input_rx,
            event_publisher,
            "telnet",
            parse_telnet_frame,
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
            .map_err(|_| AppError::Other("Send telnet write failed".to_string()))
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
            .map_err(|_| AppError::Other("Send telnet close failed".to_string()))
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
        let proxy = session.proxy;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id(session_id.to_string(), &host, port, proxy)
            .await
            .map(|info| info.session_id)
    }
}

fn parse_telnet_frame(data: &[u8]) -> TcpTerminalReadOutcome {
    const IAC: u8 = 255;
    const DONT: u8 = 254;
    const DO: u8 = 253;
    const WONT: u8 = 252;
    const WILL: u8 = 251;
    const SB: u8 = 250;
    const SE: u8 = 240;
    const ECHO: u8 = 1;
    const SUPPRESS_GO_AHEAD: u8 = 3;

    let mut text = Vec::with_capacity(data.len());
    let mut reply = Vec::new();
    let mut index = 0;

    while index < data.len() {
        if data[index] != IAC {
            text.push(data[index]);
            index += 1;
            continue;
        }

        if index + 1 >= data.len() {
            break;
        }

        let command = data[index + 1];
        if command == IAC {
            text.push(IAC);
            index += 2;
            continue;
        }

        if command == SB {
            index += 2;
            while index + 1 < data.len() {
                if data[index] == IAC && data[index + 1] == SE {
                    index += 2;
                    break;
                }
                index += 1;
            }
            continue;
        }

        if index + 2 >= data.len() {
            break;
        }

        let option = data[index + 2];
        match command {
            DO if option == SUPPRESS_GO_AHEAD => reply.extend_from_slice(&[IAC, WILL, option]),
            DO => reply.extend_from_slice(&[IAC, WONT, option]),
            WILL if option == ECHO || option == SUPPRESS_GO_AHEAD => {
                reply.extend_from_slice(&[IAC, DO, option])
            }
            WILL => reply.extend_from_slice(&[IAC, DONT, option]),
            DONT | WONT => {}
            _ => {}
        }
        index += 3;
    }

    TcpTerminalReadOutcome {
        output: String::from_utf8_lossy(&text).to_string(),
        reply,
    }
}



