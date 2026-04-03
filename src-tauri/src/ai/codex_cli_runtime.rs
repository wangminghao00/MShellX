use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::errors::{AppError, Result};
use crate::host::configure_background_command;
use crate::utils::unix_timestamp_ms;

use super::codex_config;

pub const CODEX_MCP_SERVER_MODE_FLAG: &str = "--codex-mcp-server";

const STREAM_POLL_INTERVAL: Duration = Duration::from_millis(50);
const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(5);

#[derive(Debug, Clone)]
pub struct CodexCliRequest {
    pub run_id: String,
    pub prompt: String,
    pub workdir: String,
    pub model: String,
    pub reasoning_effort: String,
    pub timeout_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CodexCliCompletionState {
    Completed,
    Failed,
    Canceled,
    TimedOut,
}

#[derive(Debug, Clone)]
pub struct CodexCliResult {
    pub assistant_text: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub state: CodexCliCompletionState,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct CodexCliStreamEvent {
    pub ts: i64,
    pub source: String,
    pub raw: Value,
    pub kind: String,
    pub normalized: Value,
}

pub async fn run_codex_cli(
    request: CodexCliRequest,
    mut should_cancel: impl FnMut() -> bool + Send + 'static,
    mut on_event: impl FnMut(CodexCliStreamEvent) + Send + 'static,
) -> Result<CodexCliResult> {
    tokio::task::spawn_blocking(move || {
        run_codex_cli_blocking(request, &mut should_cancel, &mut on_event)
    })
    .await
    .map_err(|error| AppError::Other(format!("Join Codex CLI task failed: {error}")))?
}

fn run_codex_cli_blocking(
    request: CodexCliRequest,
    should_cancel: &mut impl FnMut() -> bool,
    on_event: &mut impl FnMut(CodexCliStreamEvent),
) -> Result<CodexCliResult> {
    let cli_path = codex_config::locate_cli_path()?;
    let mut command = Command::new(&cli_path);
    configure_background_command(&mut command);
    command.arg("exec");
    command.arg("--json");
    command.arg("--skip-git-repo-check");
    if !request.workdir.trim().is_empty() {
        command.arg("-C");
        command.arg(request.workdir.trim());
    }
    if !request.model.trim().is_empty() {
        command.arg("--model");
        command.arg(request.model.trim());
    }
    if !request.reasoning_effort.trim().is_empty() {
        command.arg("-c");
        command.arg(format!(
            "model_reasoning_effort={}",
            toml::Value::String(request.reasoning_effort.trim().to_string())
        ));
    }
    append_mcp_overrides(&mut command, &request.run_id)?;
    command.arg("-");
    command.stdin(Stdio::piped());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn Codex CLI failed: {error}")))?;

    emit_process_event(
        on_event,
        "status",
        json!({
            "message": "Codex CLI process started",
            "pid": child.id(),
        }),
    );

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(request.prompt.as_bytes())
            .map_err(|error| AppError::Other(format!("Write Codex prompt failed: {error}")))?;
        let _ = stdin.flush();
    }

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Other("Codex CLI stdout is unavailable".to_string()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Other("Codex CLI stderr is unavailable".to_string()))?;
    let (tx, rx) = mpsc::channel::<StreamEvent>();
    let stdout_tx = tx.clone();
    let stderr_tx = tx.clone();

    let stdout_thread = std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        let mut line = String::new();
        loop {
            line.clear();
            match reader.read_line(&mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let _ = stdout_tx.send(StreamEvent::Stdout(line.trim_end().to_string()));
                }
                Err(error) => {
                    let _ = stdout_tx.send(StreamEvent::Error(format!(
                        "Read Codex CLI stdout failed: {error}"
                    )));
                    break;
                }
            }
        }
    });

    let stderr_thread = std::thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        let mut line = String::new();
        loop {
            line.clear();
            match reader.read_line(&mut line) {
                Ok(0) => break,
                Ok(_) => {
                    let _ = stderr_tx.send(StreamEvent::Stderr(line.trim_end().to_string()));
                }
                Err(error) => {
                    let _ = stderr_tx.send(StreamEvent::Error(format!(
                        "Read Codex CLI stderr failed: {error}"
                    )));
                    break;
                }
            }
        }
    });

    let timeout = Duration::from_millis(request.timeout_ms.max(60_000));
    let deadline = Instant::now() + timeout;
    let mut canceled = false;
    let mut timed_out = false;
    let mut stderr_text = String::new();
    let mut state = CodexOutputState::default();
    let mut last_activity = Instant::now();
    let mut last_heartbeat = Instant::now();

    loop {
        if should_cancel() && !canceled {
            canceled = true;
            let _ = child.kill();
            emit_process_event(
                on_event,
                "canceled",
                json!({ "message": "Codex CLI cancellation requested" }),
            );
        }
        if Instant::now() > deadline && !timed_out {
            timed_out = true;
            let _ = child.kill();
            emit_process_event(
                on_event,
                "timeout",
                json!({ "message": "Codex CLI request timed out" }),
            );
        }

        match rx.recv_timeout(STREAM_POLL_INTERVAL) {
            Ok(StreamEvent::Stdout(line)) => {
                last_activity = Instant::now();
                last_heartbeat = Instant::now();
                for event in process_stdout_line(&line, &mut state) {
                    on_event(event);
                }
            }
            Ok(StreamEvent::Stderr(line)) => {
                last_activity = Instant::now();
                last_heartbeat = Instant::now();
                push_line(&mut stderr_text, &line);
                on_event(CodexCliStreamEvent {
                    ts: unix_timestamp_ms() as i64,
                    source: "stderr".to_string(),
                    raw: json!({ "line": line }),
                    kind: "stderr".to_string(),
                    normalized: json!({ "line": line }),
                });
            }
            Ok(StreamEvent::Error(message)) => {
                emit_process_event(on_event, "error", json!({ "message": message }));
                let _ = child.kill();
                let _ = stdout_thread.join();
                let _ = stderr_thread.join();
                return Err(AppError::Other(message));
            }
            Err(RecvTimeoutError::Timeout) => {
                if last_heartbeat.elapsed() >= HEARTBEAT_INTERVAL {
                    on_event(CodexCliStreamEvent {
                        ts: unix_timestamp_ms() as i64,
                        source: "watchdog".to_string(),
                        raw: json!({
                            "idleMs": last_activity.elapsed().as_millis() as u64,
                        }),
                        kind: "heartbeat".to_string(),
                        normalized: json!({
                            "idleMs": last_activity.elapsed().as_millis() as u64,
                        }),
                    });
                    last_heartbeat = Instant::now();
                }
            }
            Err(RecvTimeoutError::Disconnected) => {}
        }

        if let Ok(Some(status)) = child.try_wait() {
            let _ = stdout_thread.join();
            let _ = stderr_thread.join();
            while let Ok(event) = rx.try_recv() {
                match event {
                    StreamEvent::Stdout(line) => {
                        for event in process_stdout_line(&line, &mut state) {
                            on_event(event);
                        }
                    }
                    StreamEvent::Stderr(line) => {
                        push_line(&mut stderr_text, &line);
                        on_event(CodexCliStreamEvent {
                            ts: unix_timestamp_ms() as i64,
                            source: "stderr".to_string(),
                            raw: json!({ "line": line }),
                            kind: "stderr".to_string(),
                            normalized: json!({ "line": line }),
                        });
                    }
                    StreamEvent::Error(message) => {
                        emit_process_event(on_event, "error", json!({ "message": message }));
                        return Err(AppError::Other(message));
                    }
                }
            }

            let final_state = if canceled {
                CodexCliCompletionState::Canceled
            } else if timed_out {
                CodexCliCompletionState::TimedOut
            } else if status.success() {
                CodexCliCompletionState::Completed
            } else {
                CodexCliCompletionState::Failed
            };
            let error = if matches!(final_state, CodexCliCompletionState::Failed) {
                Some(if stderr_text.trim().is_empty() {
                    format!("Codex CLI exited with {status}")
                } else {
                    stderr_text.clone()
                })
            } else if matches!(final_state, CodexCliCompletionState::TimedOut) {
                Some("Codex CLI request timed out".to_string())
            } else if matches!(final_state, CodexCliCompletionState::Canceled) {
                Some("Codex CLI canceled".to_string())
            } else {
                None
            };

            emit_process_event(
                on_event,
                match final_state {
                    CodexCliCompletionState::Completed => "completed",
                    CodexCliCompletionState::Failed => "failed",
                    CodexCliCompletionState::Canceled => "canceled",
                    CodexCliCompletionState::TimedOut => "timeout",
                },
                json!({
                    "exitCode": status.code(),
                    "error": error,
                }),
            );

            return Ok(CodexCliResult {
                assistant_text: state.assistant_text,
                stderr: stderr_text,
                exit_code: status.code(),
                state: final_state,
                error,
            });
        }
    }
}

fn append_mcp_overrides(command: &mut Command, run_id: &str) -> Result<()> {
    let exe = std::env::current_exe()
        .map_err(|error| AppError::Other(format!("Resolve current executable failed: {error}")))?;
    let command_value = toml::Value::String(exe.to_string_lossy().to_string()).to_string();
    let args_value = toml::Value::Array(vec![
        toml::Value::String(CODEX_MCP_SERVER_MODE_FLAG.to_string()),
        toml::Value::String(run_id.to_string()),
    ])
    .to_string();
    command.arg("-c");
    command.arg(format!("mcp_servers.mshellx.command={command_value}"));
    command.arg("-c");
    command.arg(format!("mcp_servers.mshellx.args={args_value}"));
    Ok(())
}

fn process_stdout_line(line: &str, state: &mut CodexOutputState) -> Vec<CodexCliStreamEvent> {
    if line.trim().is_empty() {
        return Vec::new();
    }

    match serde_json::from_str::<Value>(line) {
        Ok(value) => normalize_stdout_value(value, state),
        Err(error) => vec![CodexCliStreamEvent {
            ts: unix_timestamp_ms() as i64,
            source: "stdout".to_string(),
            raw: json!({ "line": line }),
            kind: "unparsedStdoutLine".to_string(),
            normalized: json!({
                "line": line,
                "error": error.to_string(),
            }),
        }],
    }
}

fn normalize_stdout_value(value: Value, state: &mut CodexOutputState) -> Vec<CodexCliStreamEvent> {
    let kind = value["type"].as_str().unwrap_or_default();
    match kind {
        "event_msg" => normalize_event_msg(value, state),
        "response_item" => normalize_response_item(value, state),
        "turn_context" => vec![make_stream_event(
            "stdout",
            "turnContext",
            value.clone(),
            value.get("payload").cloned().unwrap_or(Value::Null),
        )],
        "error" => vec![make_stream_event(
            "stdout",
            "error",
            value.clone(),
            value.get("payload").cloned().unwrap_or(Value::Null),
        )],
        _ => vec![make_stream_event(
            "stdout",
            "raw",
            value.clone(),
            json!({
                "type": kind,
                "payload": value.get("payload").cloned().unwrap_or(Value::Null),
            }),
        )],
    }
}

fn normalize_event_msg(value: Value, state: &mut CodexOutputState) -> Vec<CodexCliStreamEvent> {
    let payload = value.get("payload").cloned().unwrap_or(Value::Null);
    let payload_type = payload["type"].as_str().unwrap_or_default();
    match payload_type {
        "task_started" | "turn_started" => vec![make_stream_event(
            "stdout",
            "turnStarted",
            value,
            payload,
        )],
        "task_complete" | "turn_complete" => vec![make_stream_event(
            "stdout",
            "turnCompleted",
            value,
            payload,
        )],
        "agent_message_delta" => {
            let delta = extract_event_text_delta(&payload);
            if delta.is_empty() {
                vec![make_stream_event("stdout", "assistantMessageDelta", value, payload)]
            } else {
                let applied_delta = state.push_assistant_delta(&delta);
                vec![make_stream_event(
                    "stdout",
                    "textDelta",
                    value,
                    json!({
                        "delta": applied_delta,
                        "phase": payload.get("phase").cloned().unwrap_or(Value::Null),
                    }),
                )]
            }
        }
        "agent_message" => {
            let message = payload["message"]
                .as_str()
                .map(normalize_text)
                .unwrap_or_default();
            let delta = state.assistant_delta_from_full(&message);
            let mut events = Vec::new();
            if !delta.is_empty() {
                events.push(make_stream_event(
                    "stdout",
                    "textDelta",
                    value.clone(),
                    json!({
                        "delta": delta,
                        "message": message,
                        "phase": payload.get("phase").cloned().unwrap_or(Value::Null),
                    }),
                ));
            }
            events.push(make_stream_event(
                "stdout",
                "assistantMessage",
                value,
                payload,
            ));
            events
        }
        "agent_reasoning" => vec![make_stream_event("stdout", "reasoning", value, payload)],
        "exec_command_begin" | "tool_call_start" => {
            vec![make_stream_event("stdout", "toolCallStart", value, payload)]
        }
        "exec_command_end" | "tool_call_end" => {
            vec![make_stream_event("stdout", "toolCallFinish", value, payload)]
        }
        "exec_command_output_delta" | "tool_call_output_delta" => {
            vec![make_stream_event("stdout", "toolOutputDelta", value, payload)]
        }
        "exec_command_output" | "tool_call_output" => {
            vec![make_stream_event("stdout", "toolOutput", value, payload)]
        }
        "token_count" => vec![make_stream_event("stdout", "tokenCount", value, payload)],
        _ => vec![make_stream_event("stdout", "status", value, payload)],
    }
}

fn normalize_response_item(value: Value, state: &mut CodexOutputState) -> Vec<CodexCliStreamEvent> {
    let payload = value.get("payload").cloned().unwrap_or(Value::Null);
    match payload["type"].as_str().unwrap_or_default() {
        "message" => {
            let role = payload["role"].as_str().unwrap_or_default();
            let text = collect_message_text(&payload);
            let mut events = Vec::new();
            if role == "assistant" && !text.is_empty() {
                let delta = state.assistant_delta_from_full(&text);
                if !delta.is_empty() {
                    events.push(make_stream_event(
                        "stdout",
                        "textDelta",
                        value.clone(),
                        json!({
                            "delta": delta,
                            "message": text,
                            "phase": payload.get("phase").cloned().unwrap_or(Value::Null),
                        }),
                    ));
                }
            }
            events.push(make_stream_event(
                "stdout",
                "assistantMessage",
                value,
                json!({
                    "role": role,
                    "message": text,
                    "phase": payload.get("phase").cloned().unwrap_or(Value::Null),
                    "payload": payload,
                }),
            ));
            events
        }
        "reasoning" => vec![make_stream_event(
            "stdout",
            "reasoning",
            value,
            json!({
                "summary": collect_reasoning_text(&payload),
                "payload": payload,
            }),
        )],
        "function_call" => vec![make_stream_event(
            "stdout",
            "toolCallStart",
            value,
            json!({
                "callId": payload.get("call_id").cloned().unwrap_or(Value::Null),
                "name": payload.get("name").cloned().unwrap_or(Value::Null),
                "arguments": payload.get("arguments").cloned().unwrap_or(Value::Null),
            }),
        )],
        "function_call_output" => vec![make_stream_event(
            "stdout",
            "toolCallFinish",
            value,
            json!({
                "callId": payload.get("call_id").cloned().unwrap_or(Value::Null),
                "output": payload.get("output").cloned().unwrap_or(Value::Null),
            }),
        )],
        other => vec![make_stream_event(
            "stdout",
            "raw",
            value,
            json!({
                "responseItemType": other,
                "payload": payload,
            }),
        )],
    }
}

fn extract_event_text_delta(payload: &Value) -> String {
    for key in ["delta", "messageDelta", "textDelta", "text"] {
        if let Some(value) = payload.get(key).and_then(Value::as_str) {
            return normalize_text(value);
        }
    }
    String::new()
}

fn collect_message_text(payload: &Value) -> String {
    let mut parts = Vec::new();
    if let Some(items) = payload.get("content").and_then(Value::as_array) {
        for item in items {
            if let Some(text) = item
                .get("text")
                .and_then(Value::as_str)
                .or_else(|| item.get("output_text").and_then(Value::as_str))
            {
                let text = normalize_text(text);
                if !text.is_empty() {
                    parts.push(text);
                }
            }
        }
    }
    if parts.is_empty() {
        if let Some(text) = payload.get("text").and_then(Value::as_str) {
            let text = normalize_text(text);
            if !text.is_empty() {
                parts.push(text);
            }
        }
    }
    parts.join("")
}

fn collect_reasoning_text(payload: &Value) -> String {
    payload["summary"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    item["text"]
                        .as_str()
                        .or_else(|| item["summary_text"].as_str())
                        .map(normalize_text)
                        .filter(|text| !text.is_empty())
                })
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default()
}

fn make_stream_event(source: &str, kind: &str, raw: Value, normalized: Value) -> CodexCliStreamEvent {
    CodexCliStreamEvent {
        ts: unix_timestamp_ms() as i64,
        source: source.to_string(),
        raw,
        kind: kind.to_string(),
        normalized,
    }
}

fn emit_process_event(
    on_event: &mut impl FnMut(CodexCliStreamEvent),
    kind: &str,
    normalized: Value,
) {
    on_event(CodexCliStreamEvent {
        ts: unix_timestamp_ms() as i64,
        source: "process".to_string(),
        raw: json!({ "kind": kind }),
        kind: kind.to_string(),
        normalized,
    });
}

fn push_line(buffer: &mut String, line: &str) {
    if !line.is_empty() {
        if !buffer.is_empty() {
            buffer.push('\n');
        }
        buffer.push_str(line);
    }
}

fn normalize_text(value: &str) -> String {
    value.replace("\r\n", "\n")
}

#[derive(Debug, Default)]
struct CodexOutputState {
    assistant_text: String,
}

impl CodexOutputState {
    fn push_assistant_delta(&mut self, delta: &str) -> String {
        let delta = normalize_text(delta);
        if delta.is_empty() {
            return String::new();
        }
        self.assistant_text.push_str(&delta);
        delta
    }

    fn assistant_delta_from_full(&mut self, next_text: &str) -> String {
        let next_text = normalize_text(next_text);
        if next_text.is_empty() {
            return String::new();
        }
        if self.assistant_text.is_empty() {
            self.assistant_text = next_text.clone();
            return next_text;
        }
        if next_text == self.assistant_text {
            return String::new();
        }
        if next_text.starts_with(&self.assistant_text) {
            let delta = next_text[self.assistant_text.len()..].to_string();
            self.assistant_text = next_text;
            return delta;
        }
        if self.assistant_text.ends_with(&next_text) {
            return String::new();
        }
        self.assistant_text.push_str(&next_text);
        next_text
    }
}

#[derive(Debug)]
enum StreamEvent {
    Stdout(String),
    Stderr(String),
    Error(String),
}

#[cfg(test)]
mod tests {
    use super::{process_stdout_line, CodexOutputState};

    #[test]
    fn response_item_message_produces_text_delta_without_output_file() {
        let mut state = CodexOutputState::default();
        let events = process_stdout_line(
            r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Hello"}]}}"#,
            &mut state,
        );

        assert!(events.iter().any(|event| event.kind == "textDelta"));
        assert_eq!(state.assistant_text, "Hello");
    }

    #[test]
    fn function_call_and_output_are_normalized() {
        let mut state = CodexOutputState::default();
        let start = process_stdout_line(
            r#"{"type":"response_item","payload":{"type":"function_call","name":"shell_command","call_id":"call-1","arguments":"{\"command\":\"pwd\"}"}}"#,
            &mut state,
        );
        let finish = process_stdout_line(
            r#"{"type":"response_item","payload":{"type":"function_call_output","call_id":"call-1","output":"{\"ok\":true}"}}"#,
            &mut state,
        );

        assert!(start.iter().any(|event| event.kind == "toolCallStart"));
        assert!(finish.iter().any(|event| event.kind == "toolCallFinish"));
    }

    #[test]
    fn unknown_stdout_line_is_preserved() {
        let mut state = CodexOutputState::default();
        let events = process_stdout_line("not-json", &mut state);

        assert_eq!(events.len(), 1);
        assert_eq!(events[0].kind, "unparsedStdoutLine");
    }
}
