use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Instant;

use async_trait::async_trait;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, ChildStderr, ChildStdout, Command};
use tokio::sync::{mpsc, Mutex as AsyncMutex};
use tokio::task::JoinHandle;
use tokio::time::{timeout, Duration};
use tokio_stream::wrappers::UnboundedReceiverStream;

use crate::ai::models::{
    ProviderChatRequest, ProviderChunk, ProviderProfileDto, ProviderStream,
};
use crate::ai::provider::codex_cli::{
    resolve_effective_run_config, resolve_runtime_settings, CodexEffectiveRunConfig,
    CodexRuntimeSettings,
};
use crate::ai::provider::codex_events::{parse_jsonl_line, CodexJsonlState};
use crate::ai::repo::thread_session_repo;
use crate::ai::runtime::RunRegistry;
use crate::errors::{AppError, Result};

mod contract;
mod process;
#[cfg(test)]
mod contract_tests;

use self::contract::*;
use self::process::*;

const THREAD_SESSION_BINDING_VERSION_KEY: &str = "threadSessionBindingVersion";
const THREAD_SESSION_BINDING_VERSION: &str = "2026-04-08-native-direct-v2";

#[derive(Debug, Clone, Default)]
struct ExistingSessionResolution {
    session_id: Option<String>,
    discarded_session_id: Option<String>,
    discard_reason: Option<String>,
}

#[derive(Debug, Clone)]
struct CodexLaunchSettings {
    model: String,
    reasoning_effort: String,
    sandbox_mode: String,
    approval_policy: String,
}

#[derive(Debug)]
struct SpawnedCodexProcess {
    child: Child,
    output_last_message_path: PathBuf,
}

#[derive(Debug, Clone)]
struct CodexReconnectProgress {
    current: u64,
    total: u64,
    last_seen_at: Instant,
    last_detail: String,
}

#[derive(Debug, Clone)]
struct CodexTurnExecution {
    session_id: Option<String>,
    assistant_text: String,
}

#[derive(Clone)]
pub struct CodexProvider {
    runs: RunRegistry,
}

impl CodexProvider {
    pub fn new(runs: RunRegistry) -> Self {
        Self { runs }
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

        let workspace_root = std::env::current_dir()
            .map_err(|error| AppError::Other(format!("Resolve workspace root failed: {error}")))?
            .to_string_lossy()
            .to_string();
        let effective_config =
            resolve_effective_run_config(&runtime, profile, &request, &workspace_root);
        let session_resolution = resolve_existing_session_id(
            request.thread_id.as_deref(),
            &profile.id,
            &workspace_root,
            &effective_config.config_hash,
        )?;
        let launch_settings = CodexLaunchSettings::from_effective(&effective_config);

        log::info!(
            "[ai-codex] runtime resolved provider_id={} cli_path={} cli_version={} profile={} sandbox={} approval={} resumed={} model={} reasoning={} config_hash={} disabled_mcp_servers={}",
            profile.id,
            runtime.cli_path,
            runtime.cli_version,
            runtime.default_profile,
            effective_config.sandbox_mode,
            effective_config.approval_policy,
            session_resolution.session_id.is_some(),
            effective_config.model,
            effective_config.reasoning_effort,
            effective_config.config_hash,
            runtime.mcp_server_names.len()
        );

        build_stream(
            runtime,
            request,
            workspace_root,
            session_resolution,
            launch_settings,
            effective_config,
            self.runs.clone(),
            profile.id.clone(),
        )
        .await
    }
}

pub(crate) fn current_thread_session_binding_version() -> &'static str {
    THREAD_SESSION_BINDING_VERSION
}

fn resolve_existing_session_id(
    thread_id: Option<&str>,
    provider_id: &str,
    workspace_root: &str,
    config_hash: &str,
) -> Result<ExistingSessionResolution> {
    let Some(thread_id) = thread_id else {
        return Ok(ExistingSessionResolution::default());
    };
    let Some(session) = thread_session_repo::get_thread_session(thread_id, provider_id)? else {
        return Ok(ExistingSessionResolution::default());
    };
    if let Some(reason) = stale_thread_session_reason(&session, workspace_root, config_hash) {
        log::info!(
            "[ai-codex] discard stale session binding thread_id={} provider_id={} session_id={} reason={}",
            thread_id,
            provider_id,
            session.session_id,
            reason
        );
        if let Err(error) = thread_session_repo::delete_thread_session(thread_id, provider_id) {
            log::warn!(
                "[ai-codex] delete stale session binding failed thread_id={} provider_id={} error={}",
                thread_id,
                provider_id,
                error
            );
        }
        return Ok(ExistingSessionResolution {
            session_id: None,
            discarded_session_id: Some(session.session_id),
            discard_reason: Some(reason.to_string()),
        });
    }
    Ok(ExistingSessionResolution {
        session_id: Some(session.session_id),
        discarded_session_id: None,
        discard_reason: None,
    })
}

fn stale_thread_session_reason(
    session: &crate::ai::models::ProviderThreadSessionDto,
    workspace_root: &str,
    config_hash: &str,
) -> Option<&'static str> {
    if session.session_id.trim().is_empty() {
        return Some("empty_session_id");
    }
    let binding_version = session
        .metadata
        .get(THREAD_SESSION_BINDING_VERSION_KEY)
        .and_then(serde_json::Value::as_str)
        .unwrap_or_default();
    if binding_version != current_thread_session_binding_version() {
        return Some("binding_version_mismatch");
    }
    let stored_workspace_root = session.workspace_root.trim();
    if !stored_workspace_root.is_empty()
        && !workspace_roots_match(stored_workspace_root, workspace_root.trim())
    {
        return Some("workspace_root_mismatch");
    }
    let stored_config_hash = session.config_hash.trim();
    if stored_config_hash.is_empty() || stored_config_hash != config_hash.trim() {
        return Some("config_hash_mismatch");
    }
    None
}

fn workspace_roots_match(left: &str, right: &str) -> bool {
    #[cfg(windows)]
    {
        left.eq_ignore_ascii_case(right)
    }
    #[cfg(not(windows))]
    {
        left == right
    }
}

async fn build_stream(
    runtime: CodexRuntimeSettings,
    request: ProviderChatRequest,
    workspace_root: String,
    session_resolution: ExistingSessionResolution,
    launch_settings: CodexLaunchSettings,
    effective_config: CodexEffectiveRunConfig,
    runs: RunRegistry,
    provider_id: String,
) -> Result<ProviderStream> {
    let (tx, rx) = mpsc::unbounded_channel();
    let run_id = request.run_id.clone();
    let thread_id = request.thread_id.clone();

    tokio::spawn(async move {
        if let Some(reason) = session_resolution.discard_reason.as_deref() {
            let _ = tx.send(ProviderChunk::ProviderEvent {
                category: "session".to_string(),
                title: "codex.thread_session.discarded".to_string(),
                detail: format!(
                    "session={} reason={}",
                    session_resolution
                        .discarded_session_id
                        .as_deref()
                        .unwrap_or_default(),
                    reason
                ),
                data: json!({
                    "kind": "session",
                    "status": "invalidated",
                    "toolName": "",
                    "sessionId": session_resolution.discarded_session_id.clone().unwrap_or_default(),
                    "command": "",
                    "exitCode": Value::Null,
                    "reason": reason,
                    "workspaceRoot": workspace_root.clone(),
                    "configHash": effective_config.config_hash.clone(),
                }),
            });
        }

        let _ = tx.send(ProviderChunk::ProviderEvent {
            category: "provider".to_string(),
            title: "codex.effective_config".to_string(),
            detail: format!(
                "model={} reasoning={} sandbox={} approval={}",
                effective_config.model,
                effective_config.reasoning_effort,
                effective_config.sandbox_mode,
                effective_config.approval_policy
            ),
            data: json!({
                "kind": "provider",
                "status": "ready",
                "toolName": "",
                "sessionId": session_resolution.session_id.clone().unwrap_or_default(),
                "command": "",
                "exitCode": Value::Null,
                "effectiveModel": effective_config.model,
                "effectiveReasoningEffort": effective_config.reasoning_effort,
                "effectiveSandboxMode": effective_config.sandbox_mode,
                "effectiveApprovalPolicy": effective_config.approval_policy,
                "codexConfigHash": effective_config.config_hash,
                "workspaceRoot": workspace_root.clone(),
            }),
        });

        let initial_session_id = session_resolution.session_id.clone();
        let outcome = execute_codex_run(
            runtime.clone(),
            request.clone(),
            workspace_root.clone(),
            session_resolution.session_id.clone(),
            launch_settings.clone(),
            runs.clone(),
            &tx,
        )
        .await;

        match outcome {
            Ok(CodexExecOutcome::Completed) => {
                log::info!("[ai-codex] completed run_id={}", run_id);
                let _ = tx.send(ProviderChunk::Completed);
            }
            Ok(CodexExecOutcome::Canceled) => {
                log::info!("[ai-codex] canceled run_id={}", run_id);
                let _ = tx.send(ProviderChunk::Canceled);
            }
            Err(error) if runs.is_canceled(&run_id) => {
                log::info!(
                    "[ai-codex] canceled during error handling run_id={} error={}",
                    run_id,
                    error
                );
                let _ = tx.send(ProviderChunk::Canceled);
            }
            Err(error) if should_retry_without_resume(initial_session_id.as_deref(), &error) => {
                if let Some(thread_id) = thread_id.as_deref() {
                    if let Err(clear_error) =
                        thread_session_repo::delete_thread_session(thread_id, &provider_id)
                    {
                        log::warn!(
                            "[ai-codex] clear stale session binding failed run_id={} thread_id={} provider_id={} error={}",
                            run_id,
                            thread_id,
                            provider_id,
                            clear_error
                        );
                    }
                }
                log::info!(
                    "[ai-codex] retry without resume run_id={} thread_id={} provider_id={} reason={}",
                    run_id,
                    thread_id.as_deref().unwrap_or(""),
                    provider_id,
                    error
                );
                let _ = tx.send(ProviderChunk::ProviderEvent {
                    category: "session".to_string(),
                    title: "codex.thread_session.cleared".to_string(),
                    detail: format_codex_error(&error, ""),
                    data: json!({
                        "kind": "session",
                        "status": "cleared",
                        "toolName": "",
                        "sessionId": initial_session_id.unwrap_or_default(),
                        "command": "",
                        "exitCode": Value::Null,
                        "reason": "resume_failed",
                    }),
                });
                match execute_codex_run(
                    runtime,
                    request,
                    workspace_root,
                    None,
                    launch_settings,
                    runs.clone(),
                    &tx,
                )
                .await
                {
                    Ok(CodexExecOutcome::Completed) => {
                        let _ = tx.send(ProviderChunk::Completed);
                    }
                    Ok(CodexExecOutcome::Canceled) => {
                        let _ = tx.send(ProviderChunk::Canceled);
                    }
                    Err(retry_error) if runs.is_canceled(&run_id) => {
                        let _ = tx.send(ProviderChunk::Canceled);
                        log::info!(
                            "[ai-codex] canceled during fallback error handling run_id={} error={}",
                            run_id,
                            retry_error
                        );
                    }
                    Err(retry_error) => {
                        let _ = tx.send(ProviderChunk::Error(retry_error.to_string()));
                    }
                }
            }
            Err(error) => {
                let _ = tx.send(ProviderChunk::Error(error.to_string()));
            }
        }
    });

    Ok(Box::pin(UnboundedReceiverStream::new(rx)))
}

async fn execute_codex_run(
    runtime: CodexRuntimeSettings,
    request: ProviderChatRequest,
    workspace_root: String,
    current_session_id: Option<String>,
    launch_settings: CodexLaunchSettings,
    runs: RunRegistry,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
) -> Result<CodexExecOutcome> {
    let initial_session_id = current_session_id.clone();
    if runs.is_canceled(&request.run_id) {
        return Ok(CodexExecOutcome::Canceled);
    }

    let _ = tx.send(ProviderChunk::ProviderEvent {
        category: "provider".to_string(),
        title: "codex.turn.started".to_string(),
        detail: format!(
            "mode={}",
            if current_session_id.is_some() {
                "resume"
            } else {
                "fresh"
            }
        ),
        data: json!({
            "kind": "provider",
            "status": "running",
            "toolName": "",
            "sessionId": current_session_id.clone().unwrap_or_default(),
            "command": "",
            "exitCode": Value::Null,
            "codexLoopStepCount": 1,
        }),
    });

    let turn_input = render_initial_turn_input(&request);
    let turn = run_codex_turn(
        &runtime,
        &request.run_id,
        &workspace_root,
        current_session_id.as_deref(),
        &launch_settings,
        &turn_input,
        tx,
        &runs,
    )
    .await?;

    if let Some(session_id) = turn.session_id.clone() {
        let resumed = initial_session_id
            .as_deref()
            .map(|value| value == session_id.as_str())
            .unwrap_or(false);
        let _ = tx.send(ProviderChunk::ProviderSession {
            session_id,
            resumed,
            workspace_root,
        });
    }

    let answer = turn.assistant_text.trim().to_string();
    if answer.is_empty() {
        return Err(AppError::Other(
            "Codex completed without assistant output".to_string(),
        ));
    }
    let _ = tx.send(ProviderChunk::TextDelta(answer));
    Ok(CodexExecOutcome::Completed)
}

async fn run_codex_turn(
    runtime: &CodexRuntimeSettings,
    run_id: &str,
    workspace_root: &str,
    existing_session_id: Option<&str>,
    launch_settings: &CodexLaunchSettings,
    turn_input: &str,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
    runs: &RunRegistry,
) -> Result<CodexTurnExecution> {
    let mut spawned = spawn_codex_exec_process(
        runtime,
        workspace_root,
        existing_session_id,
        launch_settings,
        turn_input,
    )?;
    let output_last_message_path = spawned.output_last_message_path.clone();
    let stdout = spawned
        .child
        .stdout
        .take()
        .ok_or_else(|| AppError::Other("Codex CLI stdout is unavailable".to_string()))?;
    let stderr = spawned
        .child
        .stderr
        .take()
        .ok_or_else(|| AppError::Other("Codex CLI stderr is unavailable".to_string()))?;

    let child = Arc::new(AsyncMutex::new(spawned.child));
    runs.attach_process(run_id, child.clone());
    let stderr_buffer = Arc::new(AsyncMutex::new(String::new()));
    let stderr_task = tokio::spawn(read_stderr(stderr, stderr_buffer.clone()));
    let stream_result = run_codex_exec_stream(run_id, runs, stdout, tx, existing_session_id, &child)
        .await;

    cleanup_output_last_message_file(output_last_message_path.as_path());
    shutdown_child(&child).await;
    runs.clear_process(run_id);
    let stderr = collect_stderr_output(stderr_task, stderr_buffer).await;

    let transcript =
        stream_result.map_err(|error| AppError::Other(format_codex_error(&error, &stderr)))?;
    let raw_output = read_output_last_message(output_last_message_path.as_path())
        .or_else(|| {
            let assistant_text = transcript.assistant_text.trim();
            (!assistant_text.is_empty()).then_some(assistant_text.to_string())
        })
        .ok_or_else(|| AppError::Other("Codex completed without assistant output".to_string()))?;
    Ok(CodexTurnExecution {
        session_id: transcript.session_id,
        assistant_text: raw_output,
    })
}

