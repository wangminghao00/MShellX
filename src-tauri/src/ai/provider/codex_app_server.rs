use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{ChildStdin, ChildStdout};
use tokio::sync::mpsc;

use crate::ai::models::ProviderChunk;
use crate::errors::{AppError, Result};
use crate::utils::generate_id;

use super::codex_events::{map_notification, CodexEventState, CodexNotificationResult, CodexTurnCompletion};

#[derive(Debug, Clone)]
pub struct CodexThreadSession {
    pub thread_id: String,
    pub resumed: bool,
    pub workspace_root: String,
}

pub struct CodexAppServerClient {
    stdin: ChildStdin,
    stdout: Lines<BufReader<ChildStdout>>,
    tx: mpsc::UnboundedSender<ProviderChunk>,
    state: CodexEventState,
}

impl CodexAppServerClient {
    pub fn new(
        stdin: ChildStdin,
        stdout: ChildStdout,
        tx: mpsc::UnboundedSender<ProviderChunk>,
    ) -> Self {
        Self {
            stdin,
            stdout: BufReader::new(stdout).lines(),
            tx,
            state: CodexEventState::default(),
        }
    }

    pub async fn initialize(&mut self) -> Result<()> {
        let params = json!({
            "clientInfo": {
                "name": "mshellx_ai_assistant",
                "title": "MShellX AI Assistant",
                "version": env!("CARGO_PKG_VERSION"),
            },
            "capabilities": {
                "experimentalApi": true,
            },
        });
        let _ = self.request("initialize", params).await?;
        self.notify("initialized", None).await
    }

    pub async fn start_thread(
        &mut self,
        developer_instructions: &str,
        workspace_root: &str,
        model: &str,
    ) -> Result<CodexThreadSession> {
        let params = build_thread_params(developer_instructions, workspace_root, model);
        let response = self.request("thread/start", params).await?;
        let session = parse_thread_session(&response, workspace_root, false)?;
        self.state.bind_thread(session.thread_id.clone());
        Ok(session)
    }

    pub async fn resume_thread(
        &mut self,
        thread_id: &str,
        developer_instructions: &str,
        workspace_root: &str,
        model: &str,
    ) -> Result<CodexThreadSession> {
        let params = build_resume_params(thread_id, developer_instructions, workspace_root, model);
        let response = self.request("thread/resume", params).await?;
        let session = parse_thread_session(&response, workspace_root, true)?;
        self.state.bind_thread(session.thread_id.clone());
        Ok(session)
    }

    pub async fn start_turn(
        &mut self,
        thread_id: &str,
        input: String,
        workspace_root: &str,
        model: &str,
        reasoning_effort: &str,
    ) -> Result<String> {
        let params = build_turn_params(thread_id, input, workspace_root, model, reasoning_effort);
        let response = self.request("turn/start", params).await?;
        let turn_id = response
            .get("turn")
            .and_then(|turn| turn.get("id"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| {
                AppError::Other("Codex app-server turn/start response is missing `turn.id`".to_string())
            })?
            .to_string();
        self.state.bind_turn(turn_id.clone());
        Ok(turn_id)
    }

    pub async fn stream_turn(&mut self) -> Result<CodexTurnCompletion> {
        loop {
            match self.read_message().await? {
                RpcMessage::Notification { method, params } => {
                    let result = self.process_notification(&method, &params);
                    if let Some(completion) = result.completion {
                        return Ok(completion);
                    }
                }
                RpcMessage::Request { id, method, .. } => {
                    self.reject_server_request(id, &method).await?;
                }
                RpcMessage::Response { .. } => {
                    continue;
                }
                RpcMessage::Error { error, .. } => {
                    return Err(AppError::Other(format!(
                        "Codex app-server transport error: {}",
                        format_rpc_error(&error)
                    )));
                }
            }
        }
    }

    fn process_notification(&mut self, method: &str, params: &Value) -> CodexNotificationResult {
        let result = map_notification(method, params, &mut self.state);
        for chunk in &result.chunks {
            let _ = self.tx.send(chunk.clone());
        }
        result
    }

    async fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        let request_id = json!(generate_id());
        self.write_message(json!({
            "id": request_id,
            "method": method,
            "params": params,
        }))
        .await?;

        loop {
            match self.read_message().await? {
                RpcMessage::Response { id, result } if id == request_id => return Ok(result),
                RpcMessage::Error { id, error } if id == request_id => {
                    return Err(AppError::Other(format!(
                        "Codex app-server {} failed: {}",
                        method,
                        format_rpc_error(&error)
                    )));
                }
                RpcMessage::Notification { method, params } => {
                    let _ = self.process_notification(&method, &params);
                }
                RpcMessage::Request { id, method, .. } => {
                    self.reject_server_request(id, &method).await?;
                }
                RpcMessage::Response { .. } | RpcMessage::Error { .. } => {
                    continue;
                }
            }
        }
    }

    async fn notify(&mut self, method: &str, params: Option<Value>) -> Result<()> {
        let mut payload = json!({ "method": method });
        if let Some(params) = params {
            payload["params"] = params;
        }
        self.write_message(payload).await
    }

    async fn reject_server_request(&mut self, id: Value, method: &str) -> Result<()> {
        let detail = format!(
            "Codex requested interactive method `{method}`, but MShellX does not proxy interactive app-server requests. Configure Codex approvals for non-interactive app usage."
        );
        let _ = self.tx.send(ProviderChunk::ProviderEvent {
            category: "approval".to_string(),
            title: "Codex 请求交互审批".to_string(),
            detail: detail.clone(),
            data: json!({
                "method": method,
            }),
        });
        self.write_message(json!({
            "id": id,
            "error": {
                "code": -32601,
                "message": detail,
            },
        }))
        .await
    }

    async fn write_message(&mut self, payload: Value) -> Result<()> {
        let text = serde_json::to_string(&payload)
            .map_err(|error| AppError::Other(format!("Serialize Codex app-server request failed: {error}")))?;
        self.stdin
            .write_all(text.as_bytes())
            .await
            .map_err(|error| AppError::Other(format!("Write Codex app-server request failed: {error}")))?;
        self.stdin
            .write_all(b"\n")
            .await
            .map_err(|error| AppError::Other(format!("Write Codex app-server newline failed: {error}")))?;
        self.stdin
            .flush()
            .await
            .map_err(|error| AppError::Other(format!("Flush Codex app-server request failed: {error}")))?;
        Ok(())
    }

    async fn read_message(&mut self) -> Result<RpcMessage> {
        loop {
            let line = self
                .stdout
                .next_line()
                .await
                .map_err(|error| AppError::Other(format!("Read Codex app-server output failed: {error}")))?;
            let Some(line) = line else {
                return Err(AppError::Other(
                    "Codex app-server disconnected before the turn completed".to_string(),
                ));
            };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            return parse_rpc_message(trimmed);
        }
    }
}

fn build_thread_params(developer_instructions: &str, workspace_root: &str, model: &str) -> Value {
    let mut params = json!({
        "cwd": workspace_root,
    });
    if !developer_instructions.trim().is_empty() {
        params["developerInstructions"] = json!(developer_instructions.trim());
    }
    if !model.trim().is_empty() {
        params["model"] = json!(model.trim());
    }
    params
}

fn build_resume_params(
    thread_id: &str,
    developer_instructions: &str,
    workspace_root: &str,
    model: &str,
) -> Value {
    let mut params = json!({
        "threadId": thread_id,
        "cwd": workspace_root,
    });
    if !developer_instructions.trim().is_empty() {
        params["developerInstructions"] = json!(developer_instructions.trim());
    }
    if !model.trim().is_empty() {
        params["model"] = json!(model.trim());
    }
    params
}

fn build_turn_params(
    thread_id: &str,
    input: String,
    workspace_root: &str,
    model: &str,
    reasoning_effort: &str,
) -> Value {
    let mut params = json!({
        "threadId": thread_id,
        "cwd": workspace_root,
        "input": [
            {
                "type": "text",
                "text": input,
                "textElements": [],
            }
        ],
    });
    if !model.trim().is_empty() {
        params["model"] = json!(model.trim());
    }
    if !reasoning_effort.trim().is_empty() {
        params["effort"] = json!(reasoning_effort.trim());
    }
    params
}

fn parse_thread_session(
    response: &Value,
    workspace_root: &str,
    resumed: bool,
) -> Result<CodexThreadSession> {
    let thread_id = response
        .get("thread")
        .and_then(|thread| thread.get("id"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            AppError::Other(
                "Codex app-server thread response is missing `thread.id`".to_string(),
            )
        })?
        .to_string();
    Ok(CodexThreadSession {
        thread_id,
        resumed,
        workspace_root: workspace_root.to_string(),
    })
}

fn parse_rpc_message(raw: &str) -> Result<RpcMessage> {
    let value = serde_json::from_str::<Value>(raw)
        .map_err(|error| AppError::Other(format!("Parse Codex app-server message failed: {error}")))?;
    let id = value.get("id").cloned();
    let method = value
        .get("method")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);

    if let Some(method) = method {
        if let Some(id) = id {
            return Ok(RpcMessage::Request {
                id,
                method,
            });
        }
        return Ok(RpcMessage::Notification {
            method,
            params: value.get("params").cloned().unwrap_or(Value::Null),
        });
    }

    if let Some(id) = id {
        if let Some(result) = value.get("result") {
            return Ok(RpcMessage::Response {
                id,
                result: result.clone(),
            });
        }
        if let Some(error) = value.get("error") {
            return Ok(RpcMessage::Error {
                id,
                error: parse_rpc_error(error),
            });
        }
    }

    Err(AppError::Other(format!(
        "Unsupported Codex app-server message: {raw}"
    )))
}

fn parse_rpc_error(value: &Value) -> RpcError {
    RpcError {
        code: value.get("code").and_then(Value::as_i64).unwrap_or(-32603),
        message: value
            .get("message")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .unwrap_or("Unknown Codex app-server error")
            .to_string(),
        data: value.get("data").cloned(),
    }
}

fn format_rpc_error(error: &RpcError) -> String {
    match error.data.as_ref().and_then(stringify_error_data) {
        Some(data) if !data.is_empty() => format!("{} (code={} data={})", error.message, error.code, data),
        _ => format!("{} (code={})", error.message, error.code),
    }
}

fn stringify_error_data(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.trim().to_string()),
        Value::Null => None,
        other => serde_json::to_string(other).ok(),
    }
}

enum RpcMessage {
    Request {
        id: Value,
        method: String,
    },
    Notification {
        method: String,
        params: Value,
    },
    Response {
        id: Value,
        result: Value,
    },
    Error {
        id: Value,
        error: RpcError,
    },
}

struct RpcError {
    code: i64,
    message: String,
    data: Option<Value>,
}
