use std::sync::{Arc, Mutex};

use dashmap::DashMap;
use tokio::io::AsyncWriteExt;
use tokio::sync::{mpsc, Mutex as AsyncMutex};

use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::protocols::shared::desktop::DesktopProxyOptions;
use crate::protocols::shared::terminal::{
    normalize_terminal_outbound, publish_terminal_connected, run_tcp_terminal_loop,
    TcpTerminalInputEvent, TcpTerminalReadOutcome,
};
use crate::services::proxy::connect_tcp_async;
use crate::services::terminal_encoding::{decode_terminal_bytes, encode_terminal_text};
use crate::types::LegacyLoginMode;
use crate::utils;

const AUTOPROMPT_TIMEOUT_MS: i64 = 60_000;

#[derive(Debug, Clone)]
pub struct RloginConnectionOptions {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub proxy: Option<DesktopProxyOptions>,
    pub terminal_encoding: String,
    pub terminal_type: String,
    pub startup_command: String,
    pub legacy_login_mode: LegacyLoginMode,
    pub initial_rows: u16,
    pub initial_cols: u16,
}

impl RloginConnectionOptions {
    fn with_defaults(mut self) -> Self {
        if self.terminal_encoding.trim().is_empty() {
            self.terminal_encoding = "utf-8".to_string();
        }
        if self.terminal_type.trim().is_empty() {
            self.terminal_type = "xterm".to_string();
        }
        if self.initial_rows == 0 {
            self.initial_rows = 32;
        }
        if self.initial_cols == 0 {
            self.initial_cols = 120;
        }
        self
    }
}

#[derive(Debug, Clone)]
pub struct RloginSessionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone)]
struct RloginSessionState {
    options: RloginConnectionOptions,
    input_tx: mpsc::UnboundedSender<TcpTerminalInputEvent>,
}

#[derive(Debug, Clone)]
pub struct RloginClient {
    websocket: WebSocketService,
    sessions: Arc<DashMap<String, RloginSessionState>>,
}

impl RloginClient {
    pub fn new(websocket: WebSocketService) -> Self {
        Self {
            websocket,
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
        self.connect_with_options(RloginConnectionOptions {
            host: host.to_string(),
            port,
            username: username.to_string(),
            password: String::new(),
            proxy,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm".to_string(),
            startup_command: String::new(),
            legacy_login_mode: LegacyLoginMode::Interactive,
            initial_rows: 32,
            initial_cols: 120,
        })
        .await
    }

    pub async fn connect_with_options(
        &self,
        options: RloginConnectionOptions,
    ) -> Result<RloginSessionInfo> {
        self.connect_with_session_id_and_options(utils::generate_id(), options)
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
        self.connect_with_session_id_and_options(
            session_id,
            RloginConnectionOptions {
                host: host.to_string(),
                port,
                username: username.to_string(),
                password: String::new(),
                proxy,
                terminal_encoding: "utf-8".to_string(),
                terminal_type: "xterm".to_string(),
                startup_command: String::new(),
                legacy_login_mode: LegacyLoginMode::Interactive,
                initial_rows: 32,
                initial_cols: 120,
            },
        )
        .await
    }

    pub async fn connect_with_session_id_and_options(
        &self,
        session_id: String,
        options: RloginConnectionOptions,
    ) -> Result<RloginSessionInfo> {
        let options = options.with_defaults();
        let stream = connect_tcp_async(
            &options.host,
            options.port,
            options.proxy.as_ref(),
            std::time::Duration::from_secs(10),
        )
        .await?;

        let (reader, writer) = stream.into_split();
        let writer = Arc::new(AsyncMutex::new(writer));

        let (input_tx, input_rx) = mpsc::unbounded_channel();
        let info = RloginSessionInfo {
            session_id: session_id.clone(),
            host: options.host.clone(),
            port: options.port,
        };

        self.sessions.insert(
            session_id.clone(),
            RloginSessionState {
                options: options.clone(),
                input_tx: input_tx.clone(),
            },
        );

        {
            let hello = build_rlogin_handshake(&options.username, &options.terminal_type);
            let mut locked = writer.lock().await;
            locked.write_all(&hello).await.map_err(|error| {
                AppError::Other(format!("Rlogin handshake write failed: {error}"))
            })?;
        }

        publish_terminal_connected(&self.websocket, &session_id);

        let parser = Arc::new(Mutex::new(RloginParserState::new(&options)));
        let websocket = self.websocket.clone();
        let sessions = self.sessions.clone();
        let session_id_for_task = session_id.clone();
        tokio::spawn(run_tcp_terminal_loop(
            session_id_for_task,
            reader,
            writer,
            input_rx,
            websocket,
            "rlogin",
            move |data| {
                let mut parser = parser
                    .lock()
                    .expect("rlogin parser mutex should not be poisoned");
                parse_rlogin_frame(data, &mut parser)
            },
            move |id| {
                sessions.remove(id);
            },
        ));

        let _ = input_tx.send(TcpTerminalInputEvent::WriteRaw(build_rlogin_resize_packet(
            options.initial_rows,
            options.initial_cols,
        )));

        Ok(info)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        let encoded = encode_terminal_text(data, Some(&session.options.terminal_encoding));
        let normalized = normalize_terminal_outbound(&encoded);
        session
            .input_tx
            .send(TcpTerminalInputEvent::WriteRaw(normalized))
            .map_err(|_| AppError::Other("Send rlogin write failed".to_string()))
    }

    pub fn resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        session
            .input_tx
            .send(TcpTerminalInputEvent::WriteRaw(build_rlogin_resize_packet(
                rows, cols,
            )))
            .map_err(|_| AppError::Other("Send rlogin resize failed".to_string()))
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
        let options = session.options;
        let _ = self.disconnect(session_id);
        self.connect_with_session_id_and_options(session_id.to_string(), options)
            .await
            .map(|info| info.session_id)
    }
}

#[derive(Debug, Clone)]
struct LegacyAutoPromptState {
    mode: LegacyLoginMode,
    username: String,
    password: String,
    startup_command: String,
    started_at_ms: i64,
    username_sent: bool,
    password_sent: bool,
    startup_sent: bool,
    completed: bool,
}

impl LegacyAutoPromptState {
    fn new(options: &RloginConnectionOptions) -> Self {
        Self {
            mode: options.legacy_login_mode,
            username: options.username.clone(),
            password: options.password.clone(),
            startup_command: options.startup_command.clone(),
            started_at_ms: crate::utils::unix_timestamp_ms() as i64,
            username_sent: options.username.trim().is_empty(),
            password_sent: options.password.trim().is_empty(),
            startup_sent: options.startup_command.trim().is_empty(),
            completed: false,
        }
    }

    fn on_output(&mut self, output: &str, encoding: &str) -> Vec<u8> {
        if !matches!(self.mode, LegacyLoginMode::AutoPrompt) || self.completed {
            return Vec::new();
        }
        let now = crate::utils::unix_timestamp_ms() as i64;
        if now - self.started_at_ms > AUTOPROMPT_TIMEOUT_MS {
            self.completed = true;
            return Vec::new();
        }
        let normalized = output.trim();
        if normalized.is_empty() {
            return Vec::new();
        }
        let lowered = normalized.to_lowercase();
        let mut payload = Vec::new();

        if !self.username_sent && looks_like_username_prompt(&lowered) {
            payload.extend(encode_rlogin_line(&self.username, Some(encoding)));
            self.username_sent = true;
        }
        if !self.password_sent && looks_like_password_prompt(&lowered) {
            payload.extend(encode_rlogin_line(&self.password, Some(encoding)));
            self.password_sent = true;
        }
        if self.username_sent
            && self.password_sent
            && !self.startup_sent
            && looks_like_shell_prompt(normalized)
        {
            payload.extend(encode_rlogin_line(&self.startup_command, Some(encoding)));
            self.startup_sent = true;
            self.completed = true;
        }
        payload
    }
}

#[derive(Debug, Clone)]
struct RloginParserState {
    terminal_encoding: String,
    auto_prompt: LegacyAutoPromptState,
}

impl RloginParserState {
    fn new(options: &RloginConnectionOptions) -> Self {
        Self {
            terminal_encoding: options.terminal_encoding.clone(),
            auto_prompt: LegacyAutoPromptState::new(options),
        }
    }
}

fn build_rlogin_handshake(username: &str, terminal_type: &str) -> Vec<u8> {
    let mut hello = Vec::new();
    hello.push(0);
    hello.extend_from_slice(username.as_bytes());
    hello.push(0);
    hello.extend_from_slice(username.as_bytes());
    hello.push(0);
    hello.extend_from_slice(format!("{terminal_type}/9600").as_bytes());
    hello.push(0);
    hello
}

fn parse_rlogin_frame(data: &[u8], state: &mut RloginParserState) -> TcpTerminalReadOutcome {
    let output = decode_terminal_bytes(data, Some(&state.terminal_encoding));
    let reply = state
        .auto_prompt
        .on_output(&output, &state.terminal_encoding);
    TcpTerminalReadOutcome { output, reply }
}

fn build_rlogin_resize_packet(rows: u16, cols: u16) -> Vec<u8> {
    vec![
        0xFF,
        0xFF,
        b's',
        b's',
        ((rows >> 8) & 0xFF) as u8,
        (rows & 0xFF) as u8,
        ((cols >> 8) & 0xFF) as u8,
        (cols & 0xFF) as u8,
        0,
        0,
        0,
        0,
    ]
}

fn encode_rlogin_line(text: &str, encoding: Option<&str>) -> Vec<u8> {
    let mut encoded = encode_terminal_text(text, encoding);
    encoded.extend_from_slice(b"\r\n");
    encoded
}

fn looks_like_username_prompt(lowered: &str) -> bool {
    lowered.contains("login")
        || lowered.contains("username")
        || lowered.contains("user name")
        || lowered.contains("用户名")
        || lowered.contains("账号")
}

fn looks_like_password_prompt(lowered: &str) -> bool {
    lowered.contains("password") || lowered.contains("密码") || lowered.contains("口令")
}

fn looks_like_shell_prompt(output: &str) -> bool {
    output.lines().rev().take(4).map(str::trim).any(|line| {
        if line.is_empty() {
            return false;
        }
        line.ends_with('$') || line.ends_with('#') || line.ends_with('>') || line.ends_with('%')
    })
}

#[cfg(test)]
mod tests {
    use super::{
        build_rlogin_handshake, build_rlogin_resize_packet, encode_rlogin_line,
        LegacyAutoPromptState, RloginConnectionOptions,
    };
    use crate::types::LegacyLoginMode;

    #[test]
    fn rlogin_resize_packet_format_matches_standard() {
        let packet = build_rlogin_resize_packet(24, 80);
        assert_eq!(packet, vec![255, 255, b's', b's', 0, 24, 0, 80, 0, 0, 0, 0]);
    }

    #[test]
    fn rlogin_handshake_uses_configured_terminal_type() {
        let hello = build_rlogin_handshake("oracle", "vt100");
        assert!(hello.ends_with(&[b'v', b't', b'1', b'0', b'0', b'/', b'9', b'6', b'0', b'0', 0]));
    }

    #[test]
    fn rlogin_autoprompt_sends_credentials_and_startup_once() {
        let options = RloginConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 513,
            username: "oracle".to_string(),
            password: "pwd".to_string(),
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "vt100".to_string(),
            startup_command: "ls".to_string(),
            legacy_login_mode: LegacyLoginMode::AutoPrompt,
            initial_rows: 24,
            initial_cols: 80,
        };
        let mut state = LegacyAutoPromptState::new(&options);

        assert_eq!(
            state.on_output("Username:", "utf-8"),
            encode_rlogin_line("oracle", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("Password:", "utf-8"),
            encode_rlogin_line("pwd", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("oracle@host:~$ ", "utf-8"),
            encode_rlogin_line("ls", Some("utf-8"))
        );
        assert!(state.on_output("oracle@host:~$ ", "utf-8").is_empty());
    }

    #[test]
    fn rlogin_autoprompt_supports_chinese_prompts() {
        let options = RloginConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 513,
            username: "oracle".to_string(),
            password: "pwd".to_string(),
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "vt100".to_string(),
            startup_command: "ls".to_string(),
            legacy_login_mode: LegacyLoginMode::AutoPrompt,
            initial_rows: 24,
            initial_cols: 80,
        };
        let mut state = LegacyAutoPromptState::new(&options);

        assert_eq!(
            state.on_output("用户名:", "utf-8"),
            encode_rlogin_line("oracle", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("密码:", "utf-8"),
            encode_rlogin_line("pwd", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("oracle@host:~# ", "utf-8"),
            encode_rlogin_line("ls", Some("utf-8"))
        );
        assert!(state.on_output("oracle@host:~# ", "utf-8").is_empty());
    }
}
