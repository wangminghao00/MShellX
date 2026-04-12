use super::*;
use std::path::Path;

pub(super) async fn run_codex_exec_stream(
    run_id: &str,
    runs: &RunRegistry,
    stdout: ChildStdout,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
    existing_session_id: Option<&str>,
    child: &Arc<AsyncMutex<Child>>,
) -> Result<CodexExecTranscript> {
    const READ_POLL_INTERVAL_MS: u64 = 250;
    const RECONNECT_FINAL_GRACE_SECS: u64 = 12;

    let mut state = CodexJsonlState::new(existing_session_id.map(str::to_string));
    let mut completion_seen = false;
    let started_at = Instant::now();
    let mut reconnect_progress: Option<CodexReconnectProgress> = None;

    let mut lines = BufReader::new(stdout).lines();
    let mut polled_exit_status = None;
    loop {
        if runs.is_canceled(run_id) {
            return Err(AppError::Other("Codex execution canceled".to_string()));
        }
        let line = match timeout(
            Duration::from_millis(READ_POLL_INTERVAL_MS),
            lines.next_line(),
        )
        .await
        {
            Ok(result) => result
                .map_err(|error| AppError::Other(format!("Read Codex stdout failed: {error}")))?,
            Err(_) => {
                if let Some(status) = poll_child_exit(child).await? {
                    polled_exit_status = Some(status);
                    break;
                }
                if let Some(progress) = reconnect_progress.as_ref() {
                    if progress.total > 0 && progress.current >= progress.total {
                        if progress.last_seen_at.elapsed()
                            >= Duration::from_secs(RECONNECT_FINAL_GRACE_SECS)
                        {
                            return Err(AppError::Other(format!(
                                "Codex reconnect exhausted after {}/{} attempts: {}",
                                progress.current,
                                progress.total,
                                truncate_text(&progress.last_detail, 500)
                            )));
                        }
                    } else {
                        let reconnect_budget_secs = reconnect_wait_budget_secs(progress.total);
                        if started_at.elapsed() >= Duration::from_secs(reconnect_budget_secs) {
                            return Err(AppError::Other(format!(
                                "Codex reconnect timed out after {}/{} attempts (run {}s): {}",
                                progress.current,
                                progress.total.max(1),
                                started_at.elapsed().as_secs(),
                                truncate_text(&progress.last_detail, 500)
                            )));
                        }
                    }
                    continue;
                }
                continue;
            }
        };
        let Some(line) = line else {
            break;
        };

        let mapped = parse_jsonl_line(&line, &mut state);
        for chunk in mapped.chunks {
            match chunk {
                ProviderChunk::TextDelta(_) => {}
                ProviderChunk::ProviderEvent {
                    ref title,
                    ref detail,
                    ..
                } => {
                    track_reconnect_progress(
                        &mut reconnect_progress,
                        title.as_str(),
                        detail.as_str(),
                    );
                    let _ = tx.send(chunk);
                }
                other => {
                    let _ = tx.send(other);
                }
            }
        }
        if let Some(error) = mapped.failure {
            return Err(AppError::Other(error));
        }
        if mapped.completion {
            completion_seen = true;
        }
    }

    let status = if let Some(status) = polled_exit_status {
        status
    } else {
        let mut child = child.lock().await;
        child
            .wait()
            .await
            .map_err(|error| AppError::Other(format!("Wait Codex process failed: {error}")))?
    };

    if status.success() || completion_seen {
        Ok(CodexExecTranscript {
            session_id: state.session_id().map(str::to_string),
            assistant_text: state.assistant_text().to_string(),
        })
    } else {
        Err(AppError::Other(format!(
            "Codex execution failed (exit={})",
            status
                .code()
                .map(|code| code.to_string())
                .unwrap_or_else(|| "terminated".to_string())
        )))
    }
}

pub(super) fn spawn_codex_exec_process(
    runtime: &CodexRuntimeSettings,
    workspace_root: &str,
    existing_session_id: Option<&str>,
    launch_settings: &CodexLaunchSettings,
    turn_input: &str,
) -> Result<SpawnedCodexProcess> {
    let output_last_message_path = build_temp_path("mshellx-codex-last-message", "txt");

    let mut command = build_codex_command(&runtime.cli_path);
    command.current_dir(workspace_root);
    command.arg("exec");
    apply_exec_runtime_overrides(&mut command, launch_settings, runtime);
    if let Some(session_id) = existing_session_id {
        command.arg("resume");
        command.arg("--output-last-message");
        command.arg(output_last_message_path.as_os_str());
        command.arg(session_id);
    } else {
        command.arg("-C");
        command.arg(workspace_root);
        command.arg("--output-last-message");
        command.arg(output_last_message_path.as_os_str());
    }
    command.arg(turn_input);
    command.stdin(Stdio::null());
    command.stdout(Stdio::piped());
    command.stderr(Stdio::piped());
    command.env_remove("OPENAI_BASE_URL");
    let child = command
        .spawn()
        .map_err(|error| AppError::Other(format!("Spawn Codex CLI process failed: {error}")))?;
    Ok(SpawnedCodexProcess {
        child,
        output_last_message_path,
    })
}

fn build_codex_command(cli_path: &str) -> Command {
    #[cfg(windows)]
    {
        if is_batch_script_path(cli_path) {
            let mut command = Command::new("cmd.exe");
            command.arg("/D");
            command.arg("/C");
            command.arg(cli_path);
            return command;
        }
    }
    Command::new(cli_path)
}

#[cfg(windows)]
fn is_batch_script_path(cli_path: &str) -> bool {
    Path::new(cli_path)
        .extension()
        .and_then(|item| item.to_str())
        .map(|item| item.to_ascii_lowercase())
        .is_some_and(|ext| matches!(ext.as_str(), "cmd" | "bat"))
}

pub(super) async fn shutdown_child(child: &Arc<AsyncMutex<Child>>) {
    let mut child = child.lock().await;
    if let Ok(Some(_)) = child.try_wait() {
        return;
    }
    let _ = child.start_kill();
    let _ = child.wait().await;
}

async fn poll_child_exit(
    child: &Arc<AsyncMutex<Child>>,
) -> Result<Option<std::process::ExitStatus>> {
    let mut child = child.lock().await;
    child
        .try_wait()
        .map_err(|error| AppError::Other(format!("Poll Codex process failed: {error}")))
}

pub(super) async fn read_stderr(stderr: ChildStderr, buffer: Arc<AsyncMutex<String>>) {
    let mut lines = BufReader::new(stderr).lines();
    let mut count = 0_usize;
    while let Ok(Some(line)) = lines.next_line().await {
        if count >= 160 {
            break;
        }
        let mut shared = buffer.lock().await;
        if shared.len() >= 96 * 1024 {
            break;
        }
        if !shared.is_empty() {
            shared.push('\n');
        }
        shared.push_str(&line);
        count += 1;
    }
}

pub(super) async fn collect_stderr_output(
    mut stderr_task: JoinHandle<()>,
    buffer: Arc<AsyncMutex<String>>,
) -> String {
    match timeout(Duration::from_millis(600), &mut stderr_task).await {
        Ok(Ok(())) => buffer.lock().await.clone(),
        Ok(Err(error)) => format!("Join Codex stderr task failed: {error}"),
        Err(_) => {
            stderr_task.abort();
            let captured = buffer.lock().await.clone();
            if captured.is_empty() {
                "Read Codex stderr timed out".to_string()
            } else {
                captured
            }
        }
    }
}
