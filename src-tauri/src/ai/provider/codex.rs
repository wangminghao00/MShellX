use std::process::Stdio;
use std::sync::Arc;

use async_trait::async_trait;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, Mutex as AsyncMutex};
use tokio_stream::wrappers::UnboundedReceiverStream;

use crate::ai::models::{ProviderChatRequest, ProviderChunk, ProviderProfileDto, ProviderStream};
use crate::ai::provider::codex_app_server::CodexAppServerClient;
use crate::ai::provider::codex_cli::{app_server_args, bridge_tools, resolve_runtime_settings};
use crate::ai::provider::codex_events::CodexTurnCompletion;
use crate::ai::repo::thread_session_repo;
use crate::ai::runtime::RunRegistry;
use crate::errors::{AppError, Result};

#[derive(Clone)]
pub struct CodexProvider {
    runs: RunRegistry,
}

impl CodexProvider {
    pub fn new(runs: RunRegistry) -> Self {
        Self { runs }
    }
}

impl Default for CodexProvider {
    fn default() -> Self {
        Self::new(RunRegistry::default())
    }
}

#[async_trait]
impl crate::ai::provider::AiProvider for CodexProvider {
    async fn stream_chat(
        &self,
        profile: &ProviderProfileDto,
        request: ProviderChatRequest,
    ) -> Result<ProviderStream> {
        let runtime = resolve_runtime_settings()?;
        if !runtime.cli_available {
            return Err(AppError::Other(
                "Codex CLI is unavailable. Please verify `codex --version`.".to_string(),
            ));
        }
        if !runtime.auth_configured {
            return Err(AppError::Other(
                "Codex auth is not configured in ~/.codex/auth.json".to_string(),
            ));
        }
        if !runtime.mcp_bridge_registered {
            return Err(AppError::Other(
                if runtime.mcp_tools_missing_approval.is_empty() {
                    "Codex MCP bridge is not ready in ~/.codex/config.toml".to_string()
                } else {
                    format!(
                        "Codex MCP tool approvals are incomplete in ~/.codex/config.toml: {}",
                        runtime.mcp_tools_missing_approval.join(", ")
                    )
                },
            ));
        }

        let workspace_root = std::env::current_dir()
            .map_err(|error| AppError::Other(format!("Resolve workspace root failed: {error}")))?
            .to_string_lossy()
            .to_string();
        let existing_session_id = request
            .thread_id
            .as_deref()
            .map(|thread_id| thread_session_repo::get_thread_session(thread_id, &profile.id))
            .transpose()?
            .flatten()
            .map(|session| session.session_id);
        let turn_input = render_turn_input(&request, existing_session_id.is_some());

        log::info!(
            "[ai-codex] runtime resolved provider_id={} cli_path={} cli_version={} profile={} sandbox={} approval={} mcp_bridge={} tools={} resumed={} model={} reasoning={}",
            profile.id,
            runtime.cli_path,
            runtime.cli_version,
            runtime.default_profile,
            runtime.sandbox_mode,
            runtime.approval_policy,
            runtime.mcp_bridge_command,
            bridge_tools().join(","),
            existing_session_id.is_some(),
            request.model,
            request.reasoning_effort
        );

        let child = spawn_codex_process(&runtime.cli_path)?;
        build_stream(
            child,
            request.prompt,
            turn_input,
            workspace_root,
            existing_session_id,
            request.model,
            request.reasoning_effort,
            request.run_id,
            self.runs.clone(),
        )
        .await
    }
}

async fn build_stream(
    mut child: Child,
    prompt: String,
    turn_input: String,
    workspace_root: String,
    existing_session_id: Option<String>,
    model: String,
    reasoning_effort: String,
    run_id: String,
    runs: RunRegistry,
) -> Result<ProviderStream> {
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| AppError::Other("Codex app-server stdin is unavailable".to_string()))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::Other("Codex app-server stdout is unavailable".to_string()))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::Other("Codex app-server stderr is unavailable".to_string()))?;

    let child = Arc::new(AsyncMutex::new(child));
    runs.attach_process(&run_id, child.clone());

    let (tx, rx) = mpsc::unbounded_channel();
    let run_id_for_task = run_id.clone();

    tokio::spawn(async move {
        let stderr_task = tokio::spawn(read_stderr(stderr));
        let outcome = {
            let mut client = CodexAppServerClient::new(stdin, stdout, tx.clone());
            run_codex_session(
                &mut client,
                &tx,
                &prompt,
                &turn_input,
                &workspace_root,
                existing_session_id.as_deref(),
                &model,
                &reasoning_effort,
            )
            .await
        };
        let stderr = stderr_task
            .await
            .map_err(|error| AppError::Other(format!("Join Codex stderr task failed: {error}")))
            .unwrap_or_else(|error| error.to_string());

        shutdown_child(&child).await;
        runs.clear_process(&run_id_for_task);

        match outcome {
            Ok(CodexStreamOutcome::Completed) => {
                log::info!("[ai-codex] completed run_id={}", run_id_for_task);
                let _ = tx.send(ProviderChunk::Completed);
            }
            Ok(CodexStreamOutcome::Canceled) => {
                log::info!("[ai-codex] canceled run_id={}", run_id_for_task);
                let _ = tx.send(ProviderChunk::Canceled);
            }
            Err(error) if runs.is_canceled(&run_id_for_task) => {
                log::info!(
                    "[ai-codex] canceled during error handling run_id={} error={}",
                    run_id_for_task,
                    error
                );
                let _ = tx.send(ProviderChunk::Canceled);
            }
            Err(error) => {
                let _ = tx.send(ProviderChunk::Error(format_codex_error(&error, &stderr)));
            }
        }
    });

    Ok(Box::pin(UnboundedReceiverStream::new(rx)))
}

async fn run_codex_session(
    client: &mut CodexAppServerClient,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
    prompt: &str,
    turn_input: &str,
    workspace_root: &str,
    existing_session_id: Option<&str>,
    model: &str,
    reasoning_effort: &str,
) -> Result<CodexStreamOutcome> {
    client.initialize().await?;

    let session = match existing_session_id {
        Some(session_id) => match client
            .resume_thread(session_id, prompt, workspace_root, model)
            .await
        {
            Ok(session) => session,
            Err(error) => {
                let _ = tx.send(ProviderChunk::ProviderEvent {
                    category: "session".to_string(),
                    title: "Codex 会话恢复失败，已重建".to_string(),
                    detail: error.to_string(),
                    data: serde_json::json!({
                        "sessionId": session_id,
                    }),
                });
                client.start_thread(prompt, workspace_root, model).await?
            }
        },
        None => client.start_thread(prompt, workspace_root, model).await?,
    };

    let _ = tx.send(ProviderChunk::ProviderSession {
        session_id: session.thread_id.clone(),
        resumed: session.resumed,
        workspace_root: session.workspace_root.clone(),
        mcp_bridge_state: "registered".to_string(),
    });

    log::info!(
        "[ai-codex] thread ready thread_id={} resumed={} workspace_root={} model={} reasoning={}",
        session.thread_id,
        session.resumed,
        workspace_root,
        model,
        reasoning_effort
    );

    let _turn_id = client
        .start_turn(
            &session.thread_id,
            turn_input.to_string(),
            workspace_root,
            model,
            reasoning_effort,
        )
        .await?;

    match client.stream_turn().await? {
        CodexTurnCompletion::Completed => Ok(CodexStreamOutcome::Completed),
        CodexTurnCompletion::Interrupted => Ok(CodexStreamOutcome::Canceled),
        CodexTurnCompletion::Failed(message) => Err(AppError::Other(message)),
    }
}

fn spawn_codex_process(cli_path: &str) -> Result<Child> {
    let mut command = Command::new(cli_path);
    command.args(app_server_args());
    command.stdin(Stdio::piped());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());
    command.env_remove("OPENAI_BASE_URL");
    command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn Codex app-server process failed: {error}")))
}

async fn shutdown_child(child: &Arc<AsyncMutex<Child>>) {
    let mut child = child.lock().await;
    if let Ok(Some(_)) = child.try_wait() {
        return;
    }
    let _ = child.start_kill();
    let _ = child.wait().await;
}

async fn read_stderr(stderr: tokio::process::ChildStderr) -> String {
    let mut lines = BufReader::new(stderr).lines();
    let mut buffer = String::new();
    let mut count = 0_usize;
    while let Ok(Some(line)) = lines.next_line().await {
        if count >= 160 || buffer.len() >= 96 * 1024 {
            break;
        }
        if !buffer.is_empty() {
            buffer.push('\n');
        }
        buffer.push_str(&line);
        count += 1;
    }
    buffer
}

fn render_turn_input(request: &ProviderChatRequest, resumed: bool) -> String {
    let latest_user = request
        .messages
        .iter()
        .rev()
        .find(|message| message.role == "user")
        .map(|message| message.content.trim().to_string())
        .unwrap_or_default();

    if resumed {
        return latest_user;
    }

    let history = request
        .messages
        .iter()
        .take(request.messages.len().saturating_sub(1))
        .filter(|message| matches!(message.role.as_str(), "user" | "assistant"))
        .filter_map(|message| {
            let content = message.content.trim();
            if content.is_empty() {
                return None;
            }
            let role = if message.role == "assistant" {
                "Assistant"
            } else {
                "User"
            };
            Some(format!("{role}:\n{content}"))
        })
        .collect::<Vec<_>>()
        .join("\n\n");

    if history.is_empty() {
        latest_user
    } else {
        format!("Conversation so far:\n{history}\n\nLatest user message:\n{latest_user}")
    }
}

fn format_codex_error(error: &AppError, stderr: &str) -> String {
    let message = error.to_string();
    let stderr = stderr.trim();
    if stderr.is_empty() || message.contains(stderr) {
        return message;
    }
    format!("{message}: {}", truncate_text(stderr, 2400))
}

fn truncate_text(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let truncated = chars.by_ref().take(max_chars).collect::<String>();
    if chars.next().is_some() {
        format!("{truncated}...")
    } else {
        truncated
    }
}

enum CodexStreamOutcome {
    Completed,
    Canceled,
}

pub use crate::ai::provider::codex_cli::{hydrate_profile, read_codex_config, save_codex_config};
