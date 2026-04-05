use async_trait::async_trait;
use serde_json::{json, Value};
use tokio::io::AsyncReadExt;
use tokio::process::Command;
use tokio::sync::Semaphore;

use crate::ai::models::{PageContextSnapshotDto, ToolSchema};
use crate::application::{
    RemoteExecApplicationService, RemoteFileSystemApplicationService,
    RuntimeSessionsApplicationService,
};
use crate::errors::{AppError, Result};

use super::policy::AgentPolicy;

#[derive(Debug, Clone)]
pub struct ToolContext {
    pub run_id: String,
    pub page_context: PageContextSnapshotDto,
}

#[async_trait]
pub trait Tool: Send + Sync {
    fn name(&self) -> &'static str;
    fn schema(&self) -> ToolSchema;
    async fn execute(&self, ctx: ToolContext, input: Value) -> Result<Value>;
}

#[derive(Clone)]
pub struct ShellTool {
    policy: AgentPolicy,
    semaphore: std::sync::Arc<Semaphore>,
}

impl ShellTool {
    pub fn new(policy: AgentPolicy, semaphore: std::sync::Arc<Semaphore>) -> Self {
        Self { policy, semaphore }
    }
}

#[async_trait]
impl Tool for ShellTool {
    fn name(&self) -> &'static str {
        "shell"
    }

    fn schema(&self) -> ToolSchema {
        ToolSchema {
            name: "shell".to_string(),
            description: "Run a workspace-scoped local shell command.".to_string(),
            input_schema: json!({
                "type": "object",
                "required": ["command"],
                "properties": {
                    "command": { "type": "string" },
                    "workdir": { "type": "string" },
                    "timeoutMs": { "type": "integer", "minimum": 1000 }
                }
            }),
        }
    }

    async fn execute(&self, _ctx: ToolContext, input: Value) -> Result<Value> {
        let _permit = self
            .semaphore
            .clone()
            .acquire_owned()
            .await
            .map_err(|_| AppError::Other("Acquire shell execution slot failed".to_string()))?;
        let command_text = require_string(&input, "command")?;
        let workdir = input
            .get("workdir")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .map(|value| self.policy.resolve_workspace_path(value))
            .transpose()?
            .unwrap_or_else(|| self.policy.workspace_root().to_path_buf());
        let timeout_ms = input
            .get("timeoutMs")
            .and_then(Value::as_u64)
            .unwrap_or(self.policy.default_timeout_ms())
            .max(1_000);

        let mut command = if cfg!(target_os = "windows") {
            let mut command = Command::new("powershell");
            command.args(["-NoProfile", "-Command", &command_text]);
            command
        } else {
            let mut command = Command::new("sh");
            command.args(["-lc", &command_text]);
            command
        };

        command.current_dir(&workdir);
        command.stdout(std::process::Stdio::piped());
        command.stderr(std::process::Stdio::piped());

        let mut child = command
            .spawn()
            .map_err(|error| AppError::Other(format!("Spawn shell command failed: {error}")))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| AppError::Other("Shell stdout is unavailable".to_string()))?;
        let stderr = child
            .stderr
            .take()
            .ok_or_else(|| AppError::Other("Shell stderr is unavailable".to_string()))?;

        let max_output = self.policy.max_output_bytes() as usize;
        let stdout_task = tokio::spawn(read_limited(stdout, max_output));
        let stderr_task = tokio::spawn(read_limited(stderr, max_output));
        let wait_result =
            tokio::time::timeout(std::time::Duration::from_millis(timeout_ms), child.wait()).await;
        let status = match wait_result {
            Ok(result) => result
                .map_err(|error| AppError::Other(format!("Wait shell command failed: {error}")))?,
            Err(_) => {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Ok(json!({
                    "stdout": "",
                    "stderr": "",
                    "combined": "",
                    "exitCode": null,
                    "timedOut": true,
                    "truncated": false,
                    "canceled": false,
                }));
            }
        };

        let stdout = stdout_task
            .await
            .map_err(|error| AppError::Other(format!("Join stdout reader failed: {error}")))??;
        let stderr = stderr_task
            .await
            .map_err(|error| AppError::Other(format!("Join stderr reader failed: {error}")))??;

        Ok(json!({
            "stdout": stdout.text,
            "stderr": stderr.text,
            "combined": format!("{}{}", stdout.text, stderr.text),
            "exitCode": status.code(),
            "timedOut": false,
            "truncated": stdout.truncated || stderr.truncated,
            "canceled": false,
            "workspaceRoot": self.policy.workspace_root().to_string_lossy().to_string(),
        }))
    }
}

#[derive(Clone)]
pub struct SshTool {
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_exec: RemoteExecApplicationService,
}

impl SshTool {
    pub fn new(
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_exec: RemoteExecApplicationService,
    ) -> Self {
        Self {
            runtime_sessions,
            remote_exec,
        }
    }
}

#[async_trait]
impl Tool for SshTool {
    fn name(&self) -> &'static str {
        "ssh"
    }

    fn schema(&self) -> ToolSchema {
        ToolSchema {
            name: "ssh".to_string(),
            description: "Run a command on a remote session or connection.".to_string(),
            input_schema: json!({
                "type": "object",
                "required": ["command"],
                "properties": {
                    "command": { "type": "string" },
                    "sessionId": { "type": "string" },
                    "connectionId": { "type": "string" }
                }
            }),
        }
    }

    async fn execute(&self, _ctx: ToolContext, input: Value) -> Result<Value> {
        let command = require_string(&input, "command")?;
        let target = resolve_remote_target(&self.runtime_sessions, &input).await?;
        let result = self.remote_exec.run(&target.session_id, &command).await;
        if target.ephemeral {
            let _ = self.runtime_sessions.close(&target.session_id).await;
        }
        Ok(serde_json::to_value(result?)?)
    }
}

#[derive(Clone)]
pub struct FileTool {
    policy: AgentPolicy,
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
}

impl FileTool {
    pub fn new(
        policy: AgentPolicy,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
    ) -> Self {
        Self {
            policy,
            runtime_sessions,
            remote_fs,
        }
    }
}

#[async_trait]
impl Tool for FileTool {
    fn name(&self) -> &'static str {
        "file"
    }

    fn schema(&self) -> ToolSchema {
        ToolSchema {
            name: "file".to_string(),
            description: "Read or write a workspace or remote file.".to_string(),
            input_schema: json!({
                "type": "object",
                "required": ["action", "path", "scope"],
                "properties": {
                    "action": { "type": "string" },
                    "path": { "type": "string" },
                    "scope": { "type": "string" },
                    "content": { "type": "string" },
                    "sessionId": { "type": "string" },
                    "connectionId": { "type": "string" }
                }
            }),
        }
    }

    async fn execute(&self, _ctx: ToolContext, input: Value) -> Result<Value> {
        let action = require_string(&input, "action")?;
        let path = require_string(&input, "path")?;
        let scope = require_string(&input, "scope")?;

        match scope.as_str() {
            "workspace" => execute_workspace_file(&self.policy, &action, &path, &input).await,
            "remote" => {
                let target = resolve_remote_target(&self.runtime_sessions, &input).await?;
                let result = execute_remote_file(
                    &self.remote_fs,
                    &target.session_id,
                    &action,
                    &path,
                    &input,
                )
                .await;
                if target.ephemeral {
                    let _ = self.runtime_sessions.close(&target.session_id).await;
                }
                result
            }
            other => Err(AppError::Other(format!("Unsupported file scope `{other}`"))),
        }
    }
}

struct LimitedOutput {
    text: String,
    truncated: bool,
}

async fn read_limited<R>(mut reader: R, max_bytes: usize) -> Result<LimitedOutput>
where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut buffer = Vec::new();
    let mut chunk = [0_u8; 4096];
    let mut truncated = false;
    loop {
        let read = reader
            .read(&mut chunk)
            .await
            .map_err(|error| AppError::Other(format!("Read process output failed: {error}")))?;
        if read == 0 {
            break;
        }
        let remaining = max_bytes.saturating_sub(buffer.len());
        let take = remaining.min(read);
        buffer.extend_from_slice(&chunk[..take]);
        if take < read || buffer.len() >= max_bytes {
            truncated = true;
            break;
        }
    }
    Ok(LimitedOutput {
        text: String::from_utf8_lossy(&buffer).to_string(),
        truncated,
    })
}

async fn execute_workspace_file(
    policy: &AgentPolicy,
    action: &str,
    path: &str,
    input: &Value,
) -> Result<Value> {
    let resolved = policy.resolve_workspace_path(path)?;
    match action {
        "read" => {
            let content = tokio::fs::read_to_string(&resolved)
                .await
                .map_err(|error| AppError::Other(format!("Read workspace file failed: {error}")))?;
            Ok(json!({
                "scope": "workspace",
                "path": resolved.to_string_lossy().to_string(),
                "content": content,
            }))
        }
        "write" => {
            let content = require_string(input, "content")?;
            if let Some(parent) = resolved.parent() {
                tokio::fs::create_dir_all(parent).await.map_err(|error| {
                    AppError::Other(format!("Prepare workspace directory failed: {error}"))
                })?;
            }
            tokio::fs::write(&resolved, &content)
                .await
                .map_err(|error| {
                    AppError::Other(format!("Write workspace file failed: {error}"))
                })?;
            Ok(json!({
                "scope": "workspace",
                "path": resolved.to_string_lossy().to_string(),
                "bytes": content.len(),
            }))
        }
        other => Err(AppError::Other(format!(
            "Unsupported file action `{other}`"
        ))),
    }
}

async fn execute_remote_file(
    remote_fs: &RemoteFileSystemApplicationService,
    session_id: &str,
    action: &str,
    path: &str,
    input: &Value,
) -> Result<Value> {
    match action {
        "read" => {
            let result = remote_fs.read_file(session_id, path).await?;
            Ok(json!({
                "scope": "remote",
                "path": path,
                "content": result.content,
                "size": result.size,
            }))
        }
        "write" => {
            let content = require_string(input, "content")?;
            remote_fs.write_file(session_id, path, &content).await?;
            Ok(json!({
                "scope": "remote",
                "path": path,
                "bytes": content.len(),
            }))
        }
        other => Err(AppError::Other(format!(
            "Unsupported file action `{other}`"
        ))),
    }
}

struct RemoteTarget {
    session_id: String,
    ephemeral: bool,
}

async fn resolve_remote_target(
    runtime_sessions: &RuntimeSessionsApplicationService,
    input: &Value,
) -> Result<RemoteTarget> {
    if let Some(session_id) = input.get("sessionId").and_then(Value::as_str) {
        let session_id = session_id.trim();
        if !session_id.is_empty() {
            return Ok(RemoteTarget {
                session_id: session_id.to_string(),
                ephemeral: false,
            });
        }
    }
    let connection_id = require_string(input, "connectionId")?;
    let descriptor = runtime_sessions.open_connection(&connection_id).await?;
    Ok(RemoteTarget {
        session_id: descriptor.session_id,
        ephemeral: true,
    })
}

fn require_string(input: &Value, field: &str) -> Result<String> {
    input[field]
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .ok_or_else(|| AppError::InvalidArgumentRequired(field))
}
