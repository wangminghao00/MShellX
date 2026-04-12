use serde_json::json;

use crate::ai::repo::{run_event_repo, thread_session_repo};

#[derive(Debug, Clone)]
pub(super) struct CodexThreadSessionBinding {
    pub(super) provider_id: String,
    pub(super) session_id: String,
    pub(super) workspace_root: String,
    pub(super) config_hash: String,
    pub(super) resumed: bool,
}

pub(super) fn extract_provider_session_id(
    data: &serde_json::Value,
    runtime_metadata: serde_json::Value,
) -> Option<String> {
    if runtime_metadata
        .get("codexSessionId")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|value| !value.trim().is_empty())
    {
        return None;
    }

    let candidate = extract_first_string(
        data,
        &[
            "thread_id",
            "threadId",
            "session_id",
            "sessionId",
            "conversation_id",
            "conversationId",
        ],
    )?;
    normalize_session_id(candidate)
}

fn extract_first_string(value: &serde_json::Value, keys: &[&str]) -> Option<String> {
    match value {
        serde_json::Value::Object(map) => {
            for key in keys {
                if let Some(text) = map.get(*key).and_then(serde_json::Value::as_str) {
                    let trimmed = text.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
            for nested in map.values() {
                if let Some(found) = extract_first_string(nested, keys) {
                    return Some(found);
                }
            }
            None
        }
        serde_json::Value::Array(items) => {
            for item in items {
                if let Some(found) = extract_first_string(item, keys) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn normalize_session_id(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.len() < 8 {
        return None;
    }
    if !looks_like_session_id(trimmed) {
        return None;
    }
    Some(trimmed.to_string())
}

fn looks_like_session_id(value: &str) -> bool {
    let mut has_structure = false;
    for item in value.chars() {
        if item.is_ascii_alphanumeric() {
            if item.is_ascii_digit() {
                has_structure = true;
            }
            continue;
        }
        if matches!(item, '-' | '_' | ':' | '/' | '.') {
            has_structure = true;
            continue;
        }
        return false;
    }
    has_structure
}

pub(super) fn record_codex_thread_session_binding(
    run_id: &str,
    seq: u64,
    run: &crate::ai::models::AgentRunDto,
) -> Option<CodexThreadSessionBinding> {
    let Some(binding) = bind_codex_thread_session_if_ready(run) else {
        return None;
    };
    if let Err(error) = run_event_repo::append_run_event(
        run_id,
        seq,
        "session",
        "codex.thread_session.bound",
        &format!(
            "session={} mode={} workspace={}",
            binding.session_id,
            if binding.resumed { "resumed" } else { "fresh" },
            binding.workspace_root
        ),
        &json!({
            "kind": "session",
            "status": "bound",
            "toolName": "",
            "sessionId": binding.session_id,
            "command": "",
            "exitCode": serde_json::Value::Null,
            "providerId": binding.provider_id,
            "workspaceRoot": binding.workspace_root,
            "configHash": binding.config_hash,
            "resumed": binding.resumed,
            "mode": if binding.resumed { "resumed" } else { "fresh" },
        }),
    ) {
        log::warn!(
            "[ai-stream] append codex thread session binding event failed run_id={} error={}",
            run_id,
            error
        );
    }
    Some(binding)
}

pub(super) fn apply_thread_session_binding_runtime_metadata(
    run: &mut crate::ai::models::AgentRunDto,
    binding: &CodexThreadSessionBinding,
) {
    if !run.runtime_metadata.is_object() {
        run.runtime_metadata = json!({});
    }
    run.runtime_metadata["threadSessionBound"] = json!(true);
    run.runtime_metadata["threadSessionBindingMode"] =
        json!(if binding.resumed { "resumed" } else { "fresh" });
}

fn bind_codex_thread_session_if_ready(
    run: &crate::ai::models::AgentRunDto,
) -> Option<CodexThreadSessionBinding> {
    if run.provider_snapshot.provider_kind != Some(crate::ai::models::ProviderKind::Codex) {
        return None;
    }
    let Some(provider_id) = run.provider_snapshot.provider_id.as_deref() else {
        return None;
    };
    let Some(session_id) = run
        .runtime_metadata
        .get("codexSessionId")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return None;
    };
    let workspace_root = run
        .runtime_metadata
        .get("workspaceRoot")
        .and_then(serde_json::Value::as_str)
        .unwrap_or_default();
    let Some(config_hash) = run
        .runtime_metadata
        .get("codexConfigHash")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return None;
    };
    let resumed = run
        .runtime_metadata
        .get("sessionResumed")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    if let Ok(Some(existing)) = thread_session_repo::get_thread_session(&run.thread_id, provider_id)
    {
        if existing.provider_kind == crate::ai::models::ProviderKind::Codex
            && existing.session_id.trim() == session_id
            && existing.config_hash.trim() == config_hash
            && workspace_roots_match(existing.workspace_root.trim(), workspace_root.trim())
        {
            return None;
        }
    };
    let mut metadata = run.runtime_metadata.clone();
    if !metadata.is_object() {
        metadata = json!({});
    }
    if let Some(object) = metadata.as_object_mut() {
        object.remove("codexConfigHash");
    }
    metadata["threadSessionBindingVersion"] =
        json!(crate::ai::provider::codex::current_thread_session_binding_version());
    match thread_session_repo::bind_thread_session(
        &run.thread_id,
        provider_id,
        crate::ai::models::ProviderKind::Codex,
        session_id,
        workspace_root,
        config_hash,
        &metadata,
    ) {
        Ok(_) => Some(CodexThreadSessionBinding {
            provider_id: provider_id.to_string(),
            session_id: session_id.to_string(),
            workspace_root: workspace_root.to_string(),
            config_hash: config_hash.to_string(),
            resumed,
        }),
        Err(error) => {
            log::warn!(
                "[ai-stream] bind codex thread session failed run_id={} thread_id={} provider_id={} session_id={} error={}",
                run.id,
                run.thread_id,
                provider_id,
                session_id,
                error
            );
            None
        }
    }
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

pub(super) fn handle_codex_thread_session_clear_event(
    run: &mut crate::ai::models::AgentRunDto,
    title: &str,
    data: &mut serde_json::Value,
) -> bool {
    if !is_codex_thread_session_clear_event(title, data) {
        return false;
    }
    let cleared = run
        .provider_snapshot
        .provider_id
        .as_deref()
        .map(|provider_id| {
            if let Err(error) = thread_session_repo::delete_thread_session(&run.thread_id, provider_id)
            {
                log::warn!(
                    "[ai-stream] clear codex thread session failed run_id={} thread_id={} provider_id={} error={}",
                    run.id,
                    run.thread_id,
                    provider_id,
                    error
                );
                false
            } else {
                true
            }
        })
        .unwrap_or(false);
    if !run.runtime_metadata.is_object() {
        run.runtime_metadata = json!({});
    }
    run.runtime_metadata["threadSessionBound"] = json!(false);
    run.runtime_metadata["threadSessionBindingMode"] = json!("cleared");
    if !data.is_object() {
        *data = json!({});
    }
    if let Some(object) = data.as_object_mut() {
        object.insert("threadSessionBound".to_string(), json!(false));
        object.insert("bindingMode".to_string(), json!("cleared"));
        object.insert("threadBindingCleared".to_string(), json!(cleared));
    }
    true
}

fn is_codex_thread_session_clear_event(title: &str, data: &serde_json::Value) -> bool {
    let _ = data;
    title
        .trim()
        .eq_ignore_ascii_case("codex.thread_session.cleared")
}

pub(super) fn should_extract_codex_session(category: &str, title: &str, detail: &str) -> bool {
    let category_lc = category.trim().to_ascii_lowercase();
    if category_lc == "session" {
        return true;
    }

    let title_lc = title.trim().to_ascii_lowercase();
    let detail_lc = detail.trim().to_ascii_lowercase();
    [title_lc.as_str(), detail_lc.as_str()].iter().any(|value| {
        value.contains("session") || value.contains("thread") || value.contains("conversation")
    })
}

pub(super) fn apply_provider_runtime_metadata(
    run: &mut crate::ai::models::AgentRunDto,
    data: &serde_json::Value,
) {
    if !run.runtime_metadata.is_object() {
        run.runtime_metadata = json!({});
    }
    let mappings = [
        ("effectiveModel", "effectiveModel"),
        ("effectiveReasoningEffort", "effectiveReasoningEffort"),
        ("effectiveSandboxMode", "effectiveSandboxMode"),
        ("effectiveApprovalPolicy", "effectiveApprovalPolicy"),
        ("codexConfigHash", "codexConfigHash"),
    ];
    for (source_key, target_key) in mappings {
        if let Some(value) = data
            .get(source_key)
            .and_then(serde_json::Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            run.runtime_metadata[target_key] = json!(value);
        }
    }
    if let Some(value) = data
        .get("codexLoopStepCount")
        .and_then(serde_json::Value::as_u64)
    {
        run.runtime_metadata["codexLoopStepCount"] = json!(value);
    }
}

#[cfg(test)]
mod tests {
    use super::is_codex_thread_session_clear_event;
    use serde_json::json;

    #[test]
    fn detects_explicit_codex_thread_session_cleared_event() {
        assert!(is_codex_thread_session_clear_event(
            "codex.thread_session.cleared",
            &json!({})
        ));
        assert!(!is_codex_thread_session_clear_event(
            "provider.selected",
            &json!({ "clearThreadBinding": true })
        ));
    }
}
