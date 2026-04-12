use std::io::{Read, Write};
use std::sync::mpsc::{self, Sender};
use std::sync::Arc;
use std::time::Duration;

use dashmap::DashMap;

use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::terminal::{
    classify_serial_terminal_error, publish_terminal_closed, publish_terminal_connected,
    publish_terminal_error, publish_terminal_output,
};
use crate::services::terminal_encoding::{decode_terminal_bytes, encode_terminal_text};
use crate::utils;

#[derive(Debug, Clone)]
pub struct SerialConnectionOptions {
    pub port_name: String,
    pub baud_rate: u32,
    pub data_bits: u8,
    pub stop_bits: String,
    pub parity: String,
    pub flow_control: String,
    pub local_echo: bool,
    pub rts_on_connect: bool,
    pub dtr_on_connect: bool,
    pub terminal_encoding: String,
}

impl SerialConnectionOptions {
    fn with_defaults(mut self) -> Self {
        if self.baud_rate == 0 {
            self.baud_rate = 9600;
        }
        if !(5..=8).contains(&self.data_bits) {
            self.data_bits = 8;
        }
        if self.stop_bits.trim().is_empty() {
            self.stop_bits = "1".to_string();
        }
        if self.parity.trim().is_empty() {
            self.parity = "none".to_string();
        }
        if self.flow_control.trim().is_empty() {
            self.flow_control = "none".to_string();
        }
        if self.terminal_encoding.trim().is_empty() {
            self.terminal_encoding = "utf-8".to_string();
        }
        self
    }
}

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
    options: SerialConnectionOptions,
    input_tx: Sender<SerialInputEvent>,
}

#[derive(Debug, Clone)]
pub struct SerialClient {
    websocket: WebSocketService,
    sessions: Arc<DashMap<String, SerialSessionState>>,
}

impl SerialClient {
    pub fn new(websocket: WebSocketService) -> Self {
        Self {
            websocket,
            sessions: Arc::new(DashMap::new()),
        }
    }

    pub async fn connect(&self, port_name: &str, baud_rate: u32) -> Result<SerialSessionInfo> {
        self.connect_with_options(SerialConnectionOptions {
            port_name: port_name.to_string(),
            baud_rate,
            data_bits: 8,
            stop_bits: "1".to_string(),
            parity: "none".to_string(),
            flow_control: "none".to_string(),
            local_echo: false,
            rts_on_connect: true,
            dtr_on_connect: true,
            terminal_encoding: "utf-8".to_string(),
        })
        .await
    }

    pub async fn connect_with_options(
        &self,
        options: SerialConnectionOptions,
    ) -> Result<SerialSessionInfo> {
        self.connect_with_session_id_and_options(utils::generate_id(), options)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        session_id: String,
        port_name: &str,
        baud_rate: u32,
    ) -> Result<SerialSessionInfo> {
        self.connect_with_session_id_and_options(
            session_id,
            SerialConnectionOptions {
                port_name: port_name.to_string(),
                baud_rate,
                data_bits: 8,
                stop_bits: "1".to_string(),
                parity: "none".to_string(),
                flow_control: "none".to_string(),
                local_echo: false,
                rts_on_connect: true,
                dtr_on_connect: true,
                terminal_encoding: "utf-8".to_string(),
            },
        )
        .await
    }

    pub async fn connect_with_session_id_and_options(
        &self,
        session_id: String,
        options: SerialConnectionOptions,
    ) -> Result<SerialSessionInfo> {
        let options = options.with_defaults();
        let info = SerialSessionInfo {
            session_id: session_id.clone(),
            port_name: options.port_name.clone(),
            baud_rate: options.baud_rate,
        };

        let (input_tx, input_rx) = mpsc::channel::<SerialInputEvent>();
        self.sessions.insert(
            session_id.clone(),
            SerialSessionState {
                options: options.clone(),
                input_tx,
            },
        );

        let websocket = self.websocket.clone();
        let sessions = self.sessions.clone();
        let session_id_clone = session_id.clone();

        tokio::task::spawn_blocking(move || {
            publish_terminal_connected(&websocket, &session_id_clone);

            let mut failed = false;
            let mut user_closed = false;
            match run_serial_loop(&session_id_clone, &options, input_rx, websocket.clone()) {
                Ok(closed_by_user) => {
                    user_closed = closed_by_user;
                }
                Err(error) => {
                    failed = true;
                    publish_terminal_error(
                        &websocket,
                        &session_id_clone,
                        &classify_serial_terminal_error("serial", &error.to_string()),
                    );
                }
            }

            sessions.remove(&session_id_clone);
            if failed {
                publish_terminal_closed(&websocket, &session_id_clone, false);
            } else {
                publish_terminal_closed(&websocket, &session_id_clone, user_closed);
            }
        });

        Ok(info)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let encoded = encode_terminal_text(data, Some(&session.options.terminal_encoding));
        session
            .input_tx
            .send(SerialInputEvent::Write(encoded))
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
        let options = session.options;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id_and_options(session_id.to_string(), options)
            .await
            .map(|info| info.session_id)
    }
}

fn run_serial_loop(
    session_id: &str,
    options: &SerialConnectionOptions,
    input_rx: mpsc::Receiver<SerialInputEvent>,
    websocket: WebSocketService,
) -> Result<bool> {
    let mut builder = serialport::new(&options.port_name, options.baud_rate)
        .timeout(Duration::from_millis(100))
        .data_bits(map_data_bits(options.data_bits))
        .stop_bits(map_stop_bits(&options.stop_bits))
        .parity(map_parity(&options.parity))
        .flow_control(map_flow_control(&options.flow_control));
    builder = builder.dtr_on_open(options.dtr_on_connect);
    let mut port = builder
        .open()
        .map_err(|error| AppError::Other(format!("Open serial port failed: {error}")))?;
    port.write_request_to_send(options.rts_on_connect)
        .map_err(|error| AppError::Other(format!("Configure serial RTS failed: {error}")))?;

    let mut read_buffer = [0_u8; 8192];

    loop {
        match input_rx.try_recv() {
            Ok(SerialInputEvent::Write(data)) => {
                port.write_all(&data).map_err(|error| {
                    AppError::Other(format!("Write serial port failed: {error}"))
                })?;
                if options.local_echo {
                    let echoed = decode_terminal_bytes(&data, Some(&options.terminal_encoding));
                    publish_terminal_output(&websocket, session_id, &echoed);
                }
            }
            Ok(SerialInputEvent::Close) => return Ok(true),
            Err(mpsc::TryRecvError::Empty) => {}
            Err(mpsc::TryRecvError::Disconnected) => return Ok(false),
        }

        match port.read(&mut read_buffer) {
            Ok(0) => {}
            Ok(read) => {
                let text =
                    decode_terminal_bytes(&read_buffer[..read], Some(&options.terminal_encoding));
                publish_terminal_output(&websocket, session_id, &text);
            }
            Err(error) if error.kind() == std::io::ErrorKind::TimedOut => {}
            Err(error) => return Err(AppError::Other(format!("Read serial port failed: {error}"))),
        }
    }
}

fn map_data_bits(bits: u8) -> serialport::DataBits {
    match bits {
        5 => serialport::DataBits::Five,
        6 => serialport::DataBits::Six,
        7 => serialport::DataBits::Seven,
        _ => serialport::DataBits::Eight,
    }
}

fn map_stop_bits(bits: &str) -> serialport::StopBits {
    match bits.trim() {
        "2" => serialport::StopBits::Two,
        _ => serialport::StopBits::One,
    }
}

fn map_parity(parity: &str) -> serialport::Parity {
    match parity.trim() {
        "odd" => serialport::Parity::Odd,
        "even" => serialport::Parity::Even,
        _ => serialport::Parity::None,
    }
}

fn map_flow_control(flow_control: &str) -> serialport::FlowControl {
    match flow_control.trim() {
        "xon-xoff" => serialport::FlowControl::Software,
        "rts-cts" | "dsr-dtr" => serialport::FlowControl::Hardware,
        _ => serialport::FlowControl::None,
    }
}

#[cfg(test)]
mod tests {
    use super::{map_data_bits, map_flow_control, map_parity, map_stop_bits};

    #[test]
    fn serial_mapping_applies_expected_values() {
        assert_eq!(map_data_bits(7), serialport::DataBits::Seven);
        assert_eq!(map_stop_bits("2"), serialport::StopBits::Two);
        assert_eq!(map_parity("even"), serialport::Parity::Even);
        assert_eq!(
            map_flow_control("xon-xoff"),
            serialport::FlowControl::Software
        );
    }

    #[test]
    fn serial_mapping_falls_back_for_unsupported_modes() {
        assert_eq!(map_stop_bits("1.5"), serialport::StopBits::One);
        assert_eq!(map_parity("mark"), serialport::Parity::None);
        assert_eq!(map_parity("space"), serialport::Parity::None);
    }
}
