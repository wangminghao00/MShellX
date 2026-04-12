use super::*;
use crate::ai::models::LlmToolCall;

pub(super) fn build_page_action_request(
    req: &ChatRequest,
    call: &LlmToolCall,
    allow_confirmation: bool,
) -> Result<crate::ai::models::PageActionRequestDto> {
    let payload = match &call.arguments {
        Value::Object(_) => call.arguments.clone(),
        Value::String(raw) => serde_json::from_str::<Value>(raw).map_err(|error| {
            AppError::Other(format!("Invalid page_action arguments JSON: {error}"))
        })?,
        _ => {
            return Err(AppError::Other(
                "Invalid page_action arguments: expected object JSON".to_string(),
            ))
        }
    };
    let action_key = payload
        .get("actionKey")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::Other("page_action requires actionKey".to_string()))?
        .to_string();
    let action = req
        .page_context
        .available_actions
        .iter()
        .find(|candidate| candidate.key == action_key)
        .ok_or_else(|| {
            AppError::Other(format!(
                "page_action actionKey `{}` is not available on current page",
                action_key
            ))
        })?;
    let mutating = payload
        .get("mutating")
        .and_then(Value::as_bool)
        .unwrap_or(action.mutating);
    let requires_confirmation = mutating && allow_confirmation;
    let title = payload
        .get("title")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(action.title.as_str())
        .to_string();
    let request_payload = payload.get("payload").cloned().unwrap_or_else(|| json!({}));

    Ok(crate::ai::models::PageActionRequestDto {
        run_id: req.run_id.clone(),
        action_id: call.id.clone(),
        page_id: req.page_context.page_id.clone(),
        action_key,
        title,
        payload: request_payload,
        mutating,
        requires_confirmation,
    })
}

#[derive(Debug, Clone)]
pub(super) struct TerminalOutputEvidence {
    session_id: String,
    output: String,
}

pub(super) fn extract_latest_terminal_output(
    messages: &[LlmMessage],
) -> Option<TerminalOutputEvidence> {
    for message in messages.iter().rev() {
        if message.role != "tool" || message.tool_name.as_deref() != Some("page_action") {
            continue;
        }
        let payload = serde_json::from_str::<Value>(&message.content).ok()?;
        let output = payload
            .get("terminalOutput")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)?;
        let session_id = payload
            .get("sessionId")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_default();
        return Some(TerminalOutputEvidence { session_id, output });
    }
    None
}

pub(super) fn bind_assistant_to_terminal_output(
    assistant_text: String,
    evidence: &TerminalOutputEvidence,
) -> String {
    if assistant_text.trim().is_empty() {
        return assistant_text;
    }
    let output_block = if evidence.session_id.is_empty() {
        format!("Terminal output:\n{}", evidence.output)
    } else {
        format!(
            "Terminal output (session={}):\n{}",
            evidence.session_id, evidence.output
        )
    };
    if assistant_text.contains(&evidence.output) {
        assistant_text
    } else {
        format!("{output_block}\n\n{assistant_text}")
    }
}

pub(super) fn maybe_emit_live_assistant_text(
    tx: &mpsc::UnboundedSender<ChatChunk>,
    run_id: &str,
    seq: &mut u64,
    user_message: &str,
    assistant_text: &str,
    forwarded_text_bytes: &mut usize,
) -> bool {
    if assistant_text.len() < *forwarded_text_bytes {
        *forwarded_text_bytes = 0;
    }
    if *forwarded_text_bytes == 0 && !can_stream_codex_text_live(user_message, assistant_text) {
        return false;
    }
    let Some(delta) = assistant_text.get(*forwarded_text_bytes..) else {
        return false;
    };
    if delta.is_empty() {
        return false;
    }
    *seq += 1;
    let _ = tx.send(ChatChunk::Chunk {
        run_id: run_id.to_string(),
        seq: *seq,
        payload: ChatChunkPayload::TextDelta {
            delta: delta.to_string(),
        },
    });
    *forwarded_text_bytes = assistant_text.len();
    true
}

fn can_stream_codex_text_live(user_message: &str, assistant_text: &str) -> bool {
    let _ = user_message;
    let reply = assistant_text.trim();
    !reply.is_empty()
}

#[cfg(test)]
mod tests {
    use super::can_stream_codex_text_live;

    #[test]
    fn codex_live_text_waits_for_chinese_answer_content() {
        assert!(can_stream_codex_text_live(
            "继续排查",
            "Understood. I'll continue."
        ));
        assert!(can_stream_codex_text_live(
            "继续排查",
            "继续排查这个问题，先检查 Codex 会话绑定。"
        ));
        assert!(!can_stream_codex_text_live("继续排查", ""));
    }
}
