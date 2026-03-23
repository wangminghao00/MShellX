use std::io::{Read, Write};
use std::sync::mpsc::{self, Sender};
use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;

use crate::errors::{AppError, Result};
use crate::infrastructure::runtime_events::RuntimeEventService;
use crate::protocols::shared::terminal::{
    classify_serial_terminal_error, publish_terminal_closed, publish_terminal_connected,
    publish_terminal_error, publish_terminal_output,
};
use crate::utils;

#[derive(Debug, Clone)]
pub struct SerialSessionInfo {
    pub session_id: String,
    pub port_name: String,
    pub baud_rate: u32,
}

#[derive(Debug, Clone)]
enum SerialInputEvent {
    Write(Vec<u8>),
    Close,
}

#[derive(Debug, Clone)]
struct SerialSessionState {
    info: SerialSessionInfo,
    input_tx: Sender<SerialInputEvent>,
}

#[derive(Debug, Clone)]
pub struct SerialClient {
    event_publisher: RuntimeEventService,
    sessions: Arc<DashMap<String, SerialSessionState>>,
}

impl SerialClient {
    pub fn new(event_publisher: RuntimeEventService) -> Self {
        Self {
            event_publisher,
            sessions: Arc::new(DashMap::new()),
        }
    }

    pub async fn connect(&self, port_name: &str, baud_rate: u32) -> Result<SerialSessionInfo> {
        self.connect_with_session_id(utils::generate_id(), port_name, baud_rate)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        session_id: String,
        port_name: &str,
        baud_rate: u32,
    ) -> Result<SerialSessionInfo> {
        let info = SerialSessionInfo {
            session_id: session_id.clone(),
            port_name: port_name.to_string(),
            baud_rate,
        };

        let (input_tx, input_rx) = mpsc::channel::<SerialInputEvent>();
        self.sessions.insert(
            session_id.clone(),
            SerialSessionState {
                info: info.clone(),
                input_tx,
            },
        );

        let event_publisher = self.event_publisher.clone();
        let sessions = self.sessions.clone();
        let session_id_clone = session_id.clone();
        let port_name = port_name.to_string();
        let baud_rate = baud_rate;

        tokio::task::spawn_blocking(move || {
            publish_terminal_connected(&event_publisher, &session_id_clone);

            let mut failed = false;
            let mut user_closed = false;
            match run_serial_loop(
                &session_id_clone,
                &port_name,
                baud_rate,
                input_rx,
                event_publisher.clone(),
            ) {
                Ok(closed_by_user) => {
                    user_closed = closed_by_user;
                }
                Err(error) => {
                    failed = true;
                    publish_terminal_error(
                        &event_publisher,
                        &session_id_clone,
                        &classify_serial_terminal_error("serial", &error.to_string()),
                    );
                }
            }

            sessions.remove(&session_id_clone);
            if failed {
                publish_terminal_closed(&event_publisher, &session_id_clone, false);
            } else {
                publish_terminal_closed(&event_publisher, &session_id_clone, user_closed);
            }
        });

        Ok(info)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        session
            .input_tx
            .send(SerialInputEvent::Write(data.as_bytes().to_vec()))
            .map_err(|_| AppError::Other("Send serial write failed".to_string()))
    }

    pub fn disconnect(&self, session_id: &str) -> Result<()> {
        let session = self
            .sessions
            .remove(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        session
            .1
            .input_tx
            .send(SerialInputEvent::Close)
            .map_err(|_| AppError::Other("Send serial close failed".to_string()))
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
        let port_name = session.info.port_name;
        let baud_rate = session.info.baud_rate;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id(session_id.to_string(), &port_name, baud_rate)
            .await
            .map(|info| info.session_id)
    }
}

fn run_serial_loop(
    session_id: &str,
    port_name: &str,
    baud_rate: u32,
    input_rx: mpsc::Receiver<SerialInputEvent>,
    event_publisher: RuntimeEventService,
) -> Result<bool> {
    let mut port = serialport::new(port_name, baud_rate)
        .timeout(Duration::from_millis(100))
        .open()
        .map_err(|error| AppError::Other(format!("Open serial port failed: {error}")))?;

    let mut read_buffer = [0_u8; 8192];

    loop {
        match input_rx.try_recv() {
            Ok(SerialInputEvent::Write(data)) => {
                port.write_all(&data).map_err(|error| {
                    AppError::Other(format!("Write serial port failed: {error}"))
                })?;
            }
            Ok(SerialInputEvent::Close) => return Ok(true),
            Err(mpsc::TryRecvError::Empty) => {}
            Err(mpsc::TryRecvError::Disconnected) => return Ok(false),
        }

        match port.read(&mut read_buffer) {
            Ok(0) => {}
            Ok(read) => {
                let text = String::from_utf8_lossy(&read_buffer[..read]).to_string();
                publish_terminal_output(&event_publisher, session_id, &text);
            }
            Err(error) if error.kind() == std::io::ErrorKind::TimedOut => {}
            Err(error) => return Err(AppError::Other(format!("Read serial port failed: {error}"))),
        }
    }
}



