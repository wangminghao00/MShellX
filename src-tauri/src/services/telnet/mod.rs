use std::sync::{Arc, Mutex};

use dashmap::DashMap;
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

const TELNET_IAC: u8 = 255;
const TELNET_DONT: u8 = 254;
const TELNET_DO: u8 = 253;
const TELNET_WONT: u8 = 252;
const TELNET_WILL: u8 = 251;
const TELNET_SB: u8 = 250;
const TELNET_SE: u8 = 240;

const TELNET_OPT_BINARY: u8 = 0;
const TELNET_OPT_ECHO: u8 = 1;
const TELNET_OPT_SGA: u8 = 3;
const TELNET_OPT_TTYPE: u8 = 24;
const TELNET_OPT_NAWS: u8 = 31;

const TELNET_TTYPE_IS: u8 = 0;
const TELNET_TTYPE_SEND: u8 = 1;
const AUTOPROMPT_TIMEOUT_MS: i64 = 60_000;

#[derive(Debug, Clone)]
pub struct TelnetConnectionOptions {
    pub host: String,
    pub port: u16,
    pub proxy: Option<DesktopProxyOptions>,
    pub terminal_encoding: String,
    pub terminal_type: String,
    pub startup_command: String,
    pub username: String,
    pub password: String,
    pub legacy_login_mode: LegacyLoginMode,
    pub initial_rows: u16,
    pub initial_cols: u16,
}

impl TelnetConnectionOptions {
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
pub struct TelnetSessionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, Clone)]
struct TelnetSessionState {
    options: TelnetConnectionOptions,
    input_tx: mpsc::UnboundedSender<TcpTerminalInputEvent>,
    parser: Arc<Mutex<TelnetParserState>>,
}

#[derive(Debug, Clone)]
pub struct TelnetClient {
    websocket: WebSocketService,
    sessions: Arc<DashMap<String, TelnetSessionState>>,
}

impl TelnetClient {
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
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<TelnetSessionInfo> {
        self.connect_with_options(TelnetConnectionOptions {
            host: host.to_string(),
            port,
            proxy,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm".to_string(),
            startup_command: String::new(),
            username: String::new(),
            password: String::new(),
            legacy_login_mode: LegacyLoginMode::Interactive,
            initial_rows: 32,
            initial_cols: 120,
        })
        .await
    }

    pub async fn connect_with_options(
        &self,
        options: TelnetConnectionOptions,
    ) -> Result<TelnetSessionInfo> {
        self.connect_with_session_id_and_options(utils::generate_id(), options)
            .await
    }

    pub async fn connect_with_session_id(
        &self,
        session_id: String,
        host: &str,
        port: u16,
        proxy: Option<DesktopProxyOptions>,
    ) -> Result<TelnetSessionInfo> {
        self.connect_with_session_id_and_options(
            session_id,
            TelnetConnectionOptions {
                host: host.to_string(),
                port,
                proxy,
                terminal_encoding: "utf-8".to_string(),
                terminal_type: "xterm".to_string(),
                startup_command: String::new(),
                username: String::new(),
                password: String::new(),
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
        options: TelnetConnectionOptions,
    ) -> Result<TelnetSessionInfo> {
        let options = options.with_defaults();
        publish_terminal_connected(&self.websocket, &session_id);

        let stream = connect_tcp_async(
            &options.host,
            options.port,
            options.proxy.as_ref(),
            std::time::Duration::from_secs(10),
        )
        .await?;
        let (reader, writer) = stream.into_split();
        let writer = Arc::new(AsyncMutex::new(writer));

        let parser = Arc::new(Mutex::new(TelnetParserState::new(&options)));
        let (input_tx, input_rx) = mpsc::unbounded_channel();
        let info = TelnetSessionInfo {
            session_id: session_id.clone(),
            host: options.host.clone(),
            port: options.port,
        };
        self.sessions.insert(
            session_id.clone(),
            TelnetSessionState {
                options: options.clone(),
                input_tx: input_tx.clone(),
                parser: parser.clone(),
            },
        );

        let websocket = self.websocket.clone();
        let sessions = self.sessions.clone();
        let session_id_for_task = session_id.clone();
        tokio::spawn(run_tcp_terminal_loop(
            session_id_for_task,
            reader,
            writer,
            input_rx,
            websocket,
            "telnet",
            move |data| {
                let mut parser = parser
                    .lock()
                    .expect("telnet parser mutex should not be poisoned");
                parse_telnet_frame(data, &mut parser)
            },
            move |id| {
                sessions.remove(id);
            },
        ));

        let _ = input_tx.send(TcpTerminalInputEvent::WriteRaw(build_naws_packet(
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
        let escaped = escape_iac_bytes(&normalized);

        session
            .input_tx
            .send(TcpTerminalInputEvent::WriteRaw(escaped))
            .map_err(|_| AppError::Other("Send telnet write failed".to_string()))
    }

    pub fn resize(&self, session_id: &str, rows: u16, cols: u16) -> Result<()> {
        let session = self
            .sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        {
            let mut parser = session
                .parser
                .lock()
                .map_err(|_| AppError::Other("Lock telnet parser failed".to_string()))?;
            parser.rows = rows;
            parser.cols = cols;
        }
        session
            .input_tx
            .send(TcpTerminalInputEvent::WriteRaw(build_naws_packet(
                rows, cols,
            )))
            .map_err(|_| AppError::Other("Send telnet resize failed".to_string()))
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
    fn new(options: &TelnetConnectionOptions) -> Self {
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
            payload.extend(encode_telnet_line(&self.username, Some(encoding)));
            self.username_sent = true;
        }

        if !self.password_sent && looks_like_password_prompt(&lowered) {
            payload.extend(encode_telnet_line(&self.password, Some(encoding)));
            self.password_sent = true;
        }

        if self.username_sent
            && self.password_sent
            && !self.startup_sent
            && looks_like_shell_prompt(normalized)
        {
            payload.extend(encode_telnet_line(&self.startup_command, Some(encoding)));
            self.startup_sent = true;
            self.completed = true;
        }

        payload
    }
}

#[derive(Debug, Clone)]
struct TelnetParserState {
    pending: Vec<u8>,
    local_enabled: [bool; 256],
    remote_enabled: [bool; 256],
    rows: u16,
    cols: u16,
    terminal_encoding: String,
    terminal_type: String,
    auto_prompt: LegacyAutoPromptState,
}

impl TelnetParserState {
    fn new(options: &TelnetConnectionOptions) -> Self {
        Self {
            pending: Vec::new(),
            local_enabled: [false; 256],
            remote_enabled: [false; 256],
            rows: options.initial_rows,
            cols: options.initial_cols,
            terminal_encoding: options.terminal_encoding.clone(),
            terminal_type: options.terminal_type.clone(),
            auto_prompt: LegacyAutoPromptState::new(options),
        }
    }
}

fn parse_telnet_frame(data: &[u8], state: &mut TelnetParserState) -> TcpTerminalReadOutcome {
    let mut text_bytes = Vec::with_capacity(data.len());
    let mut reply = Vec::new();
    let mut frame = std::mem::take(&mut state.pending);
    frame.extend_from_slice(data);

    let mut index = 0;
    while index < frame.len() {
        let byte = frame[index];
        if byte != TELNET_IAC {
            text_bytes.push(byte);
            index += 1;
            continue;
        }

        if index + 1 >= frame.len() {
            break;
        }
        let command = frame[index + 1];
        if command == TELNET_IAC {
            text_bytes.push(TELNET_IAC);
            index += 2;
            continue;
        }

        if command == TELNET_SB {
            if index + 2 >= frame.len() {
                break;
            }
            let mut cursor = index + 2;
            let mut end = None;
            while cursor + 1 < frame.len() {
                if frame[cursor] == TELNET_IAC {
                    if frame[cursor + 1] == TELNET_IAC {
                        cursor += 2;
                        continue;
                    }
                    if frame[cursor + 1] == TELNET_SE {
                        end = Some(cursor);
                        break;
                    }
                }
                cursor += 1;
            }
            let Some(end) = end else {
                break;
            };
            let option = frame[index + 2];
            let payload = &frame[(index + 3)..end];
            handle_telnet_subnegotiation(option, payload, state, &mut reply);
            index = end + 2;
            continue;
        }

        if index + 2 >= frame.len() {
            break;
        }
        let option = frame[index + 2];
        handle_telnet_negotiation(command, option, state, &mut reply);
        index += 3;
    }

    if index < frame.len() {
        state.pending.extend_from_slice(&frame[index..]);
    }

    let output = decode_terminal_bytes(&text_bytes, Some(&state.terminal_encoding));
    let auto_reply = state
        .auto_prompt
        .on_output(&output, &state.terminal_encoding);
    if !auto_reply.is_empty() {
        reply.extend(auto_reply);
    }

    TcpTerminalReadOutcome { output, reply }
}

fn handle_telnet_negotiation(
    command: u8,
    option: u8,
    state: &mut TelnetParserState,
    reply: &mut Vec<u8>,
) {
    match command {
        TELNET_DO => {
            if supports_local_option(option) {
                if !state.local_enabled[option as usize] {
                    state.local_enabled[option as usize] = true;
                    reply.extend_from_slice(&[TELNET_IAC, TELNET_WILL, option]);
                    if option == TELNET_OPT_NAWS {
                        reply.extend_from_slice(&build_naws_packet(state.rows, state.cols));
                    }
                }
            } else {
                reply.extend_from_slice(&[TELNET_IAC, TELNET_WONT, option]);
            }
        }
        TELNET_DONT => {
            if state.local_enabled[option as usize] {
                state.local_enabled[option as usize] = false;
                reply.extend_from_slice(&[TELNET_IAC, TELNET_WONT, option]);
            }
        }
        TELNET_WILL => {
            if supports_remote_option(option) {
                if !state.remote_enabled[option as usize] {
                    state.remote_enabled[option as usize] = true;
                    reply.extend_from_slice(&[TELNET_IAC, TELNET_DO, option]);
                }
            } else {
                reply.extend_from_slice(&[TELNET_IAC, TELNET_DONT, option]);
            }
        }
        TELNET_WONT => {
            if state.remote_enabled[option as usize] {
                state.remote_enabled[option as usize] = false;
                reply.extend_from_slice(&[TELNET_IAC, TELNET_DONT, option]);
            }
        }
        _ => {}
    }
}

fn handle_telnet_subnegotiation(
    option: u8,
    payload: &[u8],
    state: &mut TelnetParserState,
    reply: &mut Vec<u8>,
) {
    if option == TELNET_OPT_TTYPE
        && payload.first().copied() == Some(TELNET_TTYPE_SEND)
        && state.local_enabled[TELNET_OPT_TTYPE as usize]
    {
        reply.extend_from_slice(&build_ttype_packet(&state.terminal_type));
    }
}

fn supports_local_option(option: u8) -> bool {
    matches!(
        option,
        TELNET_OPT_SGA | TELNET_OPT_BINARY | TELNET_OPT_NAWS | TELNET_OPT_TTYPE
    )
}

fn supports_remote_option(option: u8) -> bool {
    matches!(option, TELNET_OPT_ECHO | TELNET_OPT_SGA | TELNET_OPT_BINARY)
}

fn encode_telnet_line(text: &str, encoding: Option<&str>) -> Vec<u8> {
    let mut encoded = encode_terminal_text(text, encoding);
    encoded.extend_from_slice(b"\r\n");
    escape_iac_bytes(&encoded)
}

fn escape_iac_bytes(data: &[u8]) -> Vec<u8> {
    let mut output = Vec::with_capacity(data.len() + 8);
    for byte in data {
        output.push(*byte);
        if *byte == TELNET_IAC {
            output.push(TELNET_IAC);
        }
    }
    output
}

fn build_naws_packet(rows: u16, cols: u16) -> Vec<u8> {
    vec![
        TELNET_IAC,
        TELNET_SB,
        TELNET_OPT_NAWS,
        ((cols >> 8) & 0xFF) as u8,
        (cols & 0xFF) as u8,
        ((rows >> 8) & 0xFF) as u8,
        (rows & 0xFF) as u8,
        TELNET_IAC,
        TELNET_SE,
    ]
}

fn build_ttype_packet(terminal_type: &str) -> Vec<u8> {
    let mut reply = vec![TELNET_IAC, TELNET_SB, TELNET_OPT_TTYPE, TELNET_TTYPE_IS];
    reply.extend_from_slice(&escape_iac_bytes(terminal_type.as_bytes()));
    reply.extend_from_slice(&[TELNET_IAC, TELNET_SE]);
    reply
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
        build_naws_packet, encode_telnet_line, escape_iac_bytes, parse_telnet_frame,
        LegacyAutoPromptState, TelnetConnectionOptions, TelnetParserState, TELNET_DO, TELNET_IAC,
        TELNET_OPT_NAWS, TELNET_OPT_SGA, TELNET_OPT_TTYPE, TELNET_SB, TELNET_SE, TELNET_TTYPE_SEND,
        TELNET_WILL, TELNET_WONT,
    };
    use crate::types::LegacyLoginMode;

    fn parser() -> TelnetParserState {
        TelnetParserState::new(&TelnetConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 23,
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm-256color".to_string(),
            startup_command: String::new(),
            username: String::new(),
            password: String::new(),
            legacy_login_mode: LegacyLoginMode::Interactive,
            initial_rows: 24,
            initial_cols: 80,
        })
    }

    #[test]
    fn telnet_negotiation_replies_will_for_supported_do() {
        let mut state = parser();
        let outcome = parse_telnet_frame(&[TELNET_IAC, TELNET_DO, TELNET_OPT_SGA], &mut state);
        assert_eq!(outcome.reply, vec![TELNET_IAC, TELNET_WILL, TELNET_OPT_SGA]);
    }

    #[test]
    fn telnet_ttype_subnegotiation_returns_configured_terminal_type() {
        let mut state = parser();
        state.local_enabled[TELNET_OPT_TTYPE as usize] = true;
        let outcome = parse_telnet_frame(
            &[
                TELNET_IAC,
                TELNET_SB,
                TELNET_OPT_TTYPE,
                TELNET_TTYPE_SEND,
                TELNET_IAC,
                TELNET_SE,
            ],
            &mut state,
        );
        let expected_prefix = vec![TELNET_IAC, TELNET_SB, TELNET_OPT_TTYPE, 0];
        assert!(outcome.reply.starts_with(&expected_prefix));
    }

    #[test]
    fn telnet_naws_packet_encodes_cols_then_rows() {
        let packet = build_naws_packet(24, 80);
        assert_eq!(packet, vec![255, 250, 31, 0, 80, 0, 24, 255, 240]);
    }

    #[test]
    fn telnet_iac_escape_duplicates_iac_bytes() {
        let escaped = escape_iac_bytes(&[b'a', 255, b'b']);
        assert_eq!(escaped, vec![b'a', 255, 255, b'b']);
    }

    #[test]
    fn autoprompt_keeps_interactive_mode_no_output() {
        let options = TelnetConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 23,
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm".to_string(),
            startup_command: "ls".to_string(),
            username: "root".to_string(),
            password: "pwd".to_string(),
            legacy_login_mode: LegacyLoginMode::Interactive,
            initial_rows: 24,
            initial_cols: 80,
        };
        let mut state = LegacyAutoPromptState::new(&options);
        assert!(state.on_output("login:", "utf-8").is_empty());
    }

    #[test]
    fn telnet_do_naws_triggers_will_and_naws_reply() {
        let mut state = parser();
        let outcome = parse_telnet_frame(&[TELNET_IAC, TELNET_DO, TELNET_OPT_NAWS], &mut state);
        assert!(outcome
            .reply
            .starts_with(&[TELNET_IAC, TELNET_WILL, TELNET_OPT_NAWS]));
        assert!(outcome.reply.ends_with(&[TELNET_IAC, TELNET_SE]));
    }

    #[test]
    fn telnet_rejects_unsupported_do_option() {
        let mut state = parser();
        let outcome = parse_telnet_frame(&[TELNET_IAC, TELNET_DO, 42], &mut state);
        assert_eq!(outcome.reply, vec![TELNET_IAC, TELNET_WONT, 42]);
    }

    #[test]
    fn autoprompt_auto_mode_sends_credentials_and_startup_once() {
        let options = TelnetConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 23,
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm".to_string(),
            startup_command: "ls".to_string(),
            username: "root".to_string(),
            password: "pwd".to_string(),
            legacy_login_mode: LegacyLoginMode::AutoPrompt,
            initial_rows: 24,
            initial_cols: 80,
        };

        let mut state = LegacyAutoPromptState::new(&options);
        assert_eq!(
            state.on_output("login:", "utf-8"),
            encode_telnet_line("root", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("password:", "utf-8"),
            encode_telnet_line("pwd", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("root@host:~$ ", "utf-8"),
            encode_telnet_line("ls", Some("utf-8"))
        );
        assert!(state.on_output("root@host:~$ ", "utf-8").is_empty());
    }

    #[test]
    fn autoprompt_auto_mode_supports_chinese_prompts() {
        let options = TelnetConnectionOptions {
            host: "127.0.0.1".to_string(),
            port: 23,
            proxy: None,
            terminal_encoding: "utf-8".to_string(),
            terminal_type: "xterm".to_string(),
            startup_command: "ls".to_string(),
            username: "root".to_string(),
            password: "pwd".to_string(),
            legacy_login_mode: LegacyLoginMode::AutoPrompt,
            initial_rows: 24,
            initial_cols: 80,
        };

        let mut state = LegacyAutoPromptState::new(&options);
        assert_eq!(
            state.on_output("用户名:", "utf-8"),
            encode_telnet_line("root", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("密码:", "utf-8"),
            encode_telnet_line("pwd", Some("utf-8"))
        );
        assert_eq!(
            state.on_output("root@host:~# ", "utf-8"),
            encode_telnet_line("ls", Some("utf-8"))
        );
        assert!(state.on_output("root@host:~# ", "utf-8").is_empty());
    }
}
