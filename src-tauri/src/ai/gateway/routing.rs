use super::helpers::{provider_kind_label, task_hint_label};
use super::*;

fn resolve_reasoning_override(config: &Value) -> String {
    config
        .get("modelReasoningEffort")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| {
            config
                .get("reasoningEffort")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
        })
        .unwrap_or_default()
}

pub(super) fn resolve_requested_model(
    req: &ChatRequest,
    profile: &crate::ai::models::ProviderProfileDto,
) -> String {
    req.model
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| profile.default_model.trim().to_string())
}

pub(super) fn resolve_requested_reasoning(
    req: &ChatRequest,
    profile: &crate::ai::models::ProviderProfileDto,
) -> String {
    req.reasoning_effort
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| resolve_reasoning_override(&profile.config))
}

pub(super) fn route_selection_mode(req: &ChatRequest) -> &'static str {
    match req.provider_mode {
        ChatProviderMode::Explicit => "explicit",
        ChatProviderMode::Auto => {
            if req.provider_id.is_some() {
                "auto_targeted"
            } else {
                "auto"
            }
        }
    }
}

pub(super) fn route_selection_reason(req: &ChatRequest) -> &'static str {
    match req.provider_mode {
        ChatProviderMode::Explicit => "user_selected_provider",
        ChatProviderMode::Auto => {
            if req.provider_id.is_some() {
                "auto_model_match"
            } else {
                match req.task_hint {
                    ChatTaskHint::Code => "auto_task_hint_code_priority",
                    ChatTaskHint::General => "auto_task_hint_general_priority",
                }
            }
        }
    }
}

pub(super) fn route_selection_stage(candidate_index: usize) -> &'static str {
    if candidate_index == 0 {
        "primary"
    } else {
        "fallback"
    }
}

pub(super) fn route_failure_reason(message: &str) -> &'static str {
    if message.contains("returned an empty response") {
        "empty_response"
    } else {
        "provider_attempt_failed"
    }
}

pub(super) fn emit_route_transition_event(
    tx: &mpsc::UnboundedSender<ChatChunk>,
    req: &ChatRequest,
    seq: &mut u64,
    candidate_index: usize,
    profile: &crate::ai::models::ProviderProfileDto,
    model: &str,
    reasoning: &str,
    title: &str,
    status: &str,
    failure_reason: &str,
    error: &str,
) {
    *seq += 1;
    let _ = tx.send(ChatChunk::Chunk {
        run_id: req.run_id.clone(),
        seq: *seq,
        payload: ChatChunkPayload::ProviderEvent {
            category: "route".to_string(),
            title: title.to_string(),
            detail: format!(
                "stage={} provider={} failureReason={} error={}",
                route_selection_stage(candidate_index),
                profile.name,
                failure_reason,
                error
            ),
            data: json!({
                "kind": "route",
                "status": status,
                "toolName": "",
                "sessionId": "",
                "command": "",
                "exitCode": Value::Null,
                "providerId": profile.id.clone(),
                "providerName": profile.name.clone(),
                "providerKind": provider_kind_label(profile.kind),
                "model": model,
                "reasoning": reasoning,
                "routeMode": route_selection_mode(req),
                "routeStage": route_selection_stage(candidate_index),
                "routeReason": route_selection_reason(req),
                "failureReason": failure_reason,
                "error": error,
                "taskHint": task_hint_label(req.task_hint),
            }),
        },
    });
}
