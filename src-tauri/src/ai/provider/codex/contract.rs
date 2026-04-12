use super::*;
use std::path::{Path, PathBuf};

pub(super) fn render_initial_turn_input(
    request: &ProviderChatRequest,
) -> String {
    request
        .messages
        .iter()
        .rev()
        .find(|message| message.role == "user" && !message.content.trim().is_empty())
        .map(|message| message.content.trim().to_string())
        .unwrap_or_default()
}

pub(super) fn format_codex_error(error: &AppError, stderr: &str) -> String {
    let message = error.to_string();
    let stderr = stderr.trim();
    if stderr.is_empty() || message.contains(stderr) {
        return message;
    }
    format!("{message}: {}", truncate_text(stderr, 2400))
}

pub(super) fn truncate_text(value: &str, max_chars: usize) -> String {
    let mut chars = value.chars();
    let truncated = chars.by_ref().take(max_chars).collect::<String>();
    if chars.next().is_some() {
        format!("{truncated}...")
    } else {
        truncated
    }
}

pub(super) enum CodexExecOutcome {
    Completed,
    Canceled,
}

pub(super) struct CodexExecTranscript {
    pub(super) session_id: Option<String>,
    pub(super) assistant_text: String,
}

impl CodexLaunchSettings {
    pub(super) fn from_effective(config: &CodexEffectiveRunConfig) -> Self {
        Self {
            model: config.model.clone(),
            reasoning_effort: config.reasoning_effort.clone(),
            sandbox_mode: config.sandbox_mode.clone(),
            approval_policy: config.approval_policy.clone(),
        }
    }
}

pub(super) fn apply_exec_runtime_overrides(
    command: &mut Command,
    settings: &CodexLaunchSettings,
    runtime: &CodexRuntimeSettings,
) {
    command.arg("-m");
    command.arg(&settings.model);
    if !settings.reasoning_effort.trim().is_empty() {
        push_string_config_override(
            command,
            "model_reasoning_effort",
            &settings.reasoning_effort,
        );
    }
    command.arg("-s");
    command.arg(&settings.sandbox_mode);
    push_string_config_override(command, "approval_policy", &settings.approval_policy);
    for server_name in &runtime.mcp_server_names {
        push_bool_config_override(
            command,
            &format!("mcp_servers.{}.enabled", server_name.trim()),
            false,
        );
    }
}

fn push_string_config_override(command: &mut Command, key: &str, value: &str) {
    command.arg("-c");
    command.arg(format!("{key}={}", toml::Value::String(value.to_string())));
}

fn push_bool_config_override(command: &mut Command, key: &str, value: bool) {
    command.arg("-c");
    command.arg(format!("{key}={value}"));
}

pub(super) fn track_reconnect_progress(
    tracker: &mut Option<CodexReconnectProgress>,
    title: &str,
    detail: &str,
) {
    let content = format!("{title} {detail}");
    if !content.to_ascii_lowercase().contains("reconnecting") {
        return;
    }
    let (current, total) = parse_reconnect_fraction(&content).unwrap_or((1, 5));
    let now = Instant::now();
    let latest = CodexReconnectProgress {
        current,
        total,
        last_seen_at: now,
        last_detail: content.trim().to_string(),
    };
    if let Some(existing) = tracker.as_mut() {
        if current >= existing.current {
            *existing = latest;
        } else {
            existing.last_seen_at = now;
            existing.last_detail = latest.last_detail;
        }
    } else {
        *tracker = Some(latest);
    }
}

pub(super) fn reconnect_wait_budget_secs(total: u64) -> u64 {
    let normalized = total.max(1);
    (normalized * 24).max(90)
}

pub(super) fn parse_reconnect_fraction(text: &str) -> Option<(u64, u64)> {
    for raw in text.split_whitespace() {
        let token = raw.trim_matches(|ch: char| !ch.is_ascii_digit() && ch != '/');
        let Some((left, right)) = token.split_once('/') else {
            continue;
        };
        let current = left.trim().parse::<u64>().ok()?;
        let total = right.trim().parse::<u64>().ok()?;
        if current == 0 || total == 0 {
            continue;
        }
        return Some((current.min(total), total));
    }
    None
}

pub(super) fn build_temp_path(prefix: &str, extension: &str) -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!(
        "{}-{}.{}",
        prefix,
        crate::utils::generate_id(),
        extension
    ));
    path
}

pub(super) fn read_output_last_message(path: &Path) -> Option<String> {
    let content = std::fs::read_to_string(path).ok()?;
    let normalized = content
        .trim()
        .trim_start_matches('\u{feff}')
        .replace("\r\n", "\n");
    (!normalized.is_empty()).then_some(normalized)
}

pub(super) fn cleanup_output_last_message_file(path: &Path) {
    let _ = std::fs::remove_file(path);
}

pub(super) fn should_retry_without_resume(
    existing_session_id: Option<&str>,
    error: &AppError,
) -> bool {
    const RESUME_FAILURE_PATTERNS: [&str; 10] = [
        "session not found",
        "unknown session",
        "could not find session",
        "no such session",
        "invalid session",
        "session does not exist",
        "thread not found",
        "unknown thread",
        "no rollout found",
        "rollout not found",
    ];

    if existing_session_id.is_none() {
        return false;
    }
    let text = error.to_string().to_ascii_lowercase();
    let has_resume_hint = text.contains("resume") || text.contains("thread/resume");
    let has_session_hint = RESUME_FAILURE_PATTERNS
        .iter()
        .any(|pattern| text.contains(pattern));
    if !has_resume_hint && !has_session_hint {
        return false;
    }
    RESUME_FAILURE_PATTERNS
        .iter()
        .any(|pattern| text.contains(pattern))
}

