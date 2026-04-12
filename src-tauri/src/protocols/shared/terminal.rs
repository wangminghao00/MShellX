use std::sync::Arc;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::net::TcpStream;
use tokio::sync::{mpsc, Mutex};
use tokio::time::timeout;

use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;

const TCP_CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug)]
pub enum TcpTerminalInputEvent {
    Write(Vec<u8>),
    WriteRaw(Vec<u8>),
    Close,
}

#[derive(Debug, Default)]
pub struct TcpTerminalReadOutcome {
    pub output: String,
    pub reply: Vec<u8>,
}

pub async fn connect_tcp_socket(
    protocol: &'static str,
    host: &str,
    port: u16,
) -> Result<TcpStream> {
    timeout(TCP_CONNECT_TIMEOUT, TcpStream::connect((host, port)))
        .await
        .map_err(|_| {
            AppError::Other(format!(
                "{protocol} connect timed out after {}s",
                TCP_CONNECT_TIMEOUT.as_secs()
            ))
        })?
        .map_err(|error| AppError::Other(format!("{protocol} connect failed: {error}")))
}

pub fn normalize_terminal_outbound(data: &[u8]) -> Vec<u8> {
    let mut output = Vec::with_capacity(data.len() + 8);
    let mut index = 0;
    while index < data.len() {
        let byte = data[index];
        if byte == b'\n' && (index == 0 || data[index - 1] != b'\r') {
            output.push(b'\r');
        }
        output.push(byte);
        index += 1;
    }
    output
}

pub fn publish_terminal_connected(websocket: &WebSocketService, session_id: &str) {
    websocket.broadcast_terminal_event(session_id, "lifecycle", "connected");
}

pub fn publish_terminal_output(websocket: &WebSocketService, session_id: &str, output: &str) {
    if !output.is_empty() {
        websocket.broadcast_terminal_event(session_id, "stdout", output);
    }
}

pub fn publish_terminal_error(websocket: &WebSocketService, session_id: &str, detail: &str) {
    websocket.broadcast_terminal_event(session_id, "stderr", detail);
}

pub fn publish_terminal_closed(websocket: &WebSocketService, session_id: &str, user_closed: bool) {
    websocket.broadcast_terminal_event(
        session_id,
        "lifecycle",
        if user_closed {
            "closed:user"
        } else {
            "disconnected"
        },
    );
}

pub fn classify_network_terminal_error(protocol: &str, detail: &str) -> String {
    let lowered = detail.to_lowercase();
    let kind = if lowered.contains("timed out")
        || lowered.contains("connection")
        || lowered.contains("network")
    {
        "network"
    } else if lowered.contains("auth") || lowered.contains("login") {
        "auth"
    } else {
        "protocol"
    };

    format!("{kind}:{protocol}:{detail}")
}

pub fn classify_serial_terminal_error(protocol: &str, detail: &str) -> String {
    let lowered = detail.to_lowercase();
    let kind = if lowered.contains("timed out")
        || lowered.contains("busy")
        || lowered.contains("access")
        || lowered.contains("not found")
        || lowered.contains("open serial")
        || lowered.contains("read serial")
    {
        "runtime"
    } else {
        "protocol"
    };

    format!("{kind}:{protocol}:{detail}")
}

pub async fn run_tcp_terminal_loop<ReadFn, CleanupFn>(
    session_id: String,
    mut reader: OwnedReadHalf,
    writer: Arc<Mutex<OwnedWriteHalf>>,
    mut input_rx: mpsc::UnboundedReceiver<TcpTerminalInputEvent>,
    websocket: WebSocketService,
    protocol: &'static str,
    mut on_read: ReadFn,
    cleanup: CleanupFn,
) where
    ReadFn: FnMut(&[u8]) -> TcpTerminalReadOutcome + Send + 'static,
    CleanupFn: FnOnce(&str) + Send + 'static,
{
    let mut buffer = [0_u8; 8192];
    let mut user_closed = false;

    loop {
        tokio::select! {
            maybe_input = input_rx.recv() => {
                let Some(input) = maybe_input else { break; };
                match input {
                    TcpTerminalInputEvent::Write(data) => {
                        let mut locked = writer.lock().await;
                        let normalized = normalize_terminal_outbound(&data);
                        if let Err(error) = locked.write_all(&normalized).await {
                            publish_terminal_error(
                                &websocket,
                                &session_id,
                                &classify_network_terminal_error(protocol, &error.to_string()),
                            );
                            break;
                        }
                    }
                    TcpTerminalInputEvent::WriteRaw(data) => {
                        let mut locked = writer.lock().await;
                        if let Err(error) = locked.write_all(&data).await {
                            publish_terminal_error(
                                &websocket,
                                &session_id,
                                &classify_network_terminal_error(protocol, &error.to_string()),
                            );
                            break;
                        }
                    }
                    TcpTerminalInputEvent::Close => {
                        user_closed = true;
                        break;
                    }
                }
            }
            result = reader.read(&mut buffer) => {
                match result {
                    Ok(0) => break,
                    Ok(read) => {
                        let outcome = on_read(&buffer[..read]);
                        if !outcome.reply.is_empty() {
                            let mut locked = writer.lock().await;
                            if let Err(error) = locked.write_all(&outcome.reply).await {
                                publish_terminal_error(
                                    &websocket,
                                    &session_id,
                                    &classify_network_terminal_error(protocol, &error.to_string()),
                                );
                                break;
                            }
                        }
                        publish_terminal_output(&websocket, &session_id, &outcome.output);
                    }
                    Err(error) => {
                        publish_terminal_error(
                            &websocket,
                            &session_id,
                            &classify_network_terminal_error(protocol, &error.to_string()),
                        );
                        break;
                    }
                }
            }
        }
    }

    cleanup(&session_id);
    publish_terminal_closed(&websocket, &session_id, user_closed);
}
