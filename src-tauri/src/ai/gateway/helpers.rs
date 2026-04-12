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
