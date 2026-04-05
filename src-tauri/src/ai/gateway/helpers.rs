use super::*;

pub(super) fn emit_step_update(
    tx: &mpsc::UnboundedSender<ChatChunk>,
    run_id: &str,
    seq: &mut u64,
    step: crate::ai::models::AgentStepDto,
) {
    *seq += 1;
    let _ = tx.send(ChatChunk::Chunk {
        run_id: run_id.to_string(),
        seq: *seq,
        payload: ChatChunkPayload::StepUpdated { step },
    });
}

pub(super) fn emit_step_updates(
    tx: &mpsc::UnboundedSender<ChatChunk>,
    run_id: &str,
    seq: &mut u64,
    steps: Vec<crate::ai::models::AgentStepDto>,
) {
    for step in steps {
        emit_step_update(tx, run_id, seq, step);
    }
}

pub(super) fn summarize_context(req: &ChatRequest) -> String {
    let mut parts = Vec::new();
    if !req.page_context.page_title.trim().is_empty() {
        parts.push(format!("页面 {}", req.page_context.page_title.trim()));
    }
    if !req.page_context.page_path.trim().is_empty() {
        parts.push(format!("路径 {}", req.page_context.page_path.trim()));
    }
    if !req.page_context.summary.trim().is_empty() {
        parts.push("已包含页面摘要".to_string());
    }
    if req.page_context.selected_entity != Value::Null {
        parts.push("已包含选中实体".to_string());
    }
    if req.page_context.data != Value::Null {
        parts.push("已包含页面数据".to_string());
    }
    if let Some(session_id) = req.page_context.active_session_id.as_deref() {
        if !session_id.trim().is_empty() {
            parts.push(format!("会话 {}", session_id.trim()));
        }
    }
    if parts.is_empty() {
        "已完成上下文整理".to_string()
    } else {
        format!("已整理 {}", parts.join("，"))
    }
}

pub(super) fn provider_kind_label(kind: ProviderKind) -> &'static str {
    match kind {
        ProviderKind::Codex => "codex",
        ProviderKind::ClaudeCode => "claudeCode",
        ProviderKind::Local => "local",
    }
}

pub(super) fn stringify_tool_output(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => serde_json::to_string_pretty(other).unwrap_or_else(|_| other.to_string()),
    }
}

pub(super) fn stringify_compact(value: &Value) -> String {
    let raw = serde_json::to_string(value).unwrap_or_else(|_| value.to_string());
    let mut chars = raw.chars();
    let shortened = chars.by_ref().take(400).collect::<String>();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

pub(super) fn task_hint_label(value: ChatTaskHint) -> &'static str {
    match value {
        ChatTaskHint::Code => "code",
        ChatTaskHint::General => "general",
    }
}

pub(super) fn candidate_summary(items: &[crate::ai::models::ProviderProfileDto]) -> String {
    let providers = items
        .iter()
        .map(|profile| format!("{}:{:?}", profile.id, profile.kind))
        .collect::<Vec<_>>()
        .join(",");
    format!("count={} providers=[{}]", items.len(), providers)
}
