use serde_json::Value;

use crate::ai::models::ProviderChunk;

#[derive(Debug, Clone, Default)]
pub struct CodexJsonlState {
    assistant_text: String,
    session_id: Option<String>,
}

impl CodexJsonlState {
    pub fn new(session_id: Option<String>) -> Self {
        Self {
            assistant_text: String::new(),
            session_id,
        }
    }

    pub fn session_id(&self) -> Option<&str> {
        self.session_id.as_deref()
    }

    pub fn assistant_text(&self) -> &str {
        self.assistant_text.as_str()
    }

    fn bind_session(&mut self, session_id: String) {
        self.session_id = Some(session_id);
    }
}

#[derive(Debug, Clone, Default)]
pub struct CodexJsonlEvent {
    pub chunks: Vec<ProviderChunk>,
    pub discovered_session_id: Option<String>,
    pub completion: bool,
    pub failure: Option<String>,
}

pub fn parse_jsonl_line(line: &str, state: &mut CodexJsonlState) -> CodexJsonlEvent {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return CodexJsonlEvent::default();
    }

    let value = match serde_json::from_str::<Value>(trimmed) {
        Ok(value) => value,
        Err(_) => {
            append_assistant_text(state, trimmed);
            return CodexJsonlEvent {
                chunks: vec![ProviderChunk::ProviderEvent {
                    category: "provider".to_string(),
                    title: "codex.stdout".to_string(),
                    detail: truncate_text(trimmed, 600),
                    data: Value::Null,
                }],
                discovered_session_id: None,
                completion: false,
                failure: None,
            };
        }
    };

    let mut event = CodexJsonlEvent::default();
    let view = event_view(&value);
    let use_root_fallback = !std::ptr::eq(view, &value);
    let event_type = event_type(view, use_root_fallback.then_some(&value));
    let summary = event_summary(view);
    let category = event_category(&event_type);

    let discovered_session = discover_session_id(view).or_else(|| {
        if use_root_fallback {
            discover_session_id(&value)
        } else {
            None
        }
    });
    if let Some(session_id) = discovered_session {
        if state.session_id() != Some(session_id.as_str()) {
            state.bind_session(session_id.clone());
            event.discovered_session_id = Some(session_id);
        }
    }

    let extracted_delta = extract_assistant_delta(&event_type, view, state).or_else(|| {
        if use_root_fallback {
            extract_assistant_delta(&event_type, &value, state)
        } else {
            None
        }
    });
    if let Some(delta) = extracted_delta {
        event.chunks.push(ProviderChunk::TextDelta(delta));
    }

    let has_text_chunk = event
        .chunks
        .iter()
        .any(|chunk| matches!(chunk, ProviderChunk::TextDelta(_)));
    if should_emit_provider_event(&event_type, has_text_chunk) {
        event.chunks.push(ProviderChunk::ProviderEvent {
            category: category.to_string(),
            title: if event_type.is_empty() {
                "codex.event".to_string()
            } else {
                event_type.clone()
            },
            detail: summary,
            data: normalize_provider_event_data(category, &event_type, &value),
        });
    }

    if is_completion_event(&event_type) {
        event.completion = true;
    }

    if is_failure_event(&event_type) {
        event.failure = Some(failure_message(view, use_root_fallback.then_some(&value)));
    }

    event
}

fn append_assistant_text(state: &mut CodexJsonlState, text: &str) {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return;
    }
    if !state.assistant_text.is_empty() {
        state.assistant_text.push('\n');
    }
    state.assistant_text.push_str(trimmed);
}

fn event_view<'a>(value: &'a Value) -> &'a Value {
    value
        .get("event")
        .filter(|event| event.is_object())
        .unwrap_or(value)
}

fn should_emit_provider_event(event_type: &str, has_text_chunk: bool) -> bool {
    if event_type.is_empty() {
        return true;
    }
    if matches!(
        event_type,
        "item/agentMessage/delta"
            | "item/assistantMessage/delta"
            | "assistant_message_delta"
            | "response.output_text.delta"
            | "output_text.delta"
    ) {
        return !has_text_chunk;
    }
    !has_text_chunk
        || event_type.contains("tool")
        || event_type.contains("command")
        || event_type.contains("mcp")
        || event_type.contains("error")
}

fn event_type(primary: &Value, fallback: Option<&Value>) -> String {
    read_event_type(primary)
        .or_else(|| fallback.and_then(read_event_type))
        .unwrap_or_default()
}

fn read_event_type(value: &Value) -> Option<String> {
    value
        .get("type")
        .or_else(|| value.get("event"))
        .or_else(|| value.get("kind"))
        .or_else(|| value.get("name"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(str::to_string)
}

fn event_category(event_type: &str) -> &str {
    let normalized = event_type.to_ascii_lowercase();
    if normalized.contains("error") || normalized.contains("fail") {
        "error"
    } else if normalized.contains("mcp") {
        "mcp"
    } else if normalized.contains("tool") {
        "tool"
    } else if normalized.contains("command") || normalized.contains("shell") {
        "command"
    } else if normalized.contains("reasoning") {
        "reasoning"
    } else if normalized.contains("session")
        || normalized.contains("thread")
        || normalized.contains("conversation")
    {
        "session"
    } else if normalized.contains("plan") {
        "plan"
    } else if normalized.contains("usage") || normalized.contains("token") {
        "metrics"
    } else {
        "provider"
    }
}

fn event_summary(value: &Value) -> String {
    let candidate = extract_string(
        value,
        &[
            "message",
            "detail",
            "summary",
            "status",
            "delta",
            "text",
            "output_text",
            "outputText",
            "reason",
        ],
    );
    if let Some(candidate) = candidate {
        return truncate_text(&candidate, 600);
    }
    truncate_text(
        &serde_json::to_string(value).unwrap_or_else(|_| "{}".to_string()),
        600,
    )
}

fn normalize_provider_event_data(category: &str, event_type: &str, value: &Value) -> Value {
    let status = extract_string(value, &["status", "state", "result", "phase"])
        .unwrap_or_else(|| derive_provider_status(category, event_type));
    let tool_name = extract_string(
        value,
        &[
            "tool_name",
            "toolName",
            "tool",
            "name",
            "command_name",
            "commandName",
        ],
    )
    .unwrap_or_default();
    let session_id = extract_string(
        value,
        &[
            "session_id",
            "sessionId",
            "thread_id",
            "threadId",
            "conversation_id",
        ],
    )
    .unwrap_or_default();
    let command = extract_string(value, &["command", "cmd"]).unwrap_or_default();
    let exit_code = extract_i64(value, &["exit_code", "exitCode"]).unwrap_or_default();
    serde_json::json!({
        "kind": category,
        "status": status,
        "toolName": tool_name,
        "sessionId": session_id,
        "command": command,
        "exitCode": exit_code,
        "raw": truncate_value(value, 4000),
    })
}

fn derive_provider_status(category: &str, event_type: &str) -> String {
    let normalized = format!(
        "{} {}",
        category.to_ascii_lowercase(),
        event_type.to_ascii_lowercase()
    );
    if normalized.contains("error") || normalized.contains("fail") {
        "failed".to_string()
    } else if normalized.contains("complete") || normalized.contains("done") {
        "completed".to_string()
    } else if normalized.contains("start") || normalized.contains("begin") {
        "started".to_string()
    } else {
        "running".to_string()
    }
}

fn is_completion_event(event_type: &str) -> bool {
    let normalized = event_type.to_ascii_lowercase();
    if normalized.is_empty() {
        return false;
    }
    normalized == "completed"
        || normalized.ends_with(".completed")
        || normalized.ends_with("/completed")
        || normalized.contains("turn.completed")
        || normalized.contains("response.completed")
        || normalized.contains("task.completed")
}

fn is_failure_event(event_type: &str) -> bool {
    let normalized = event_type.to_ascii_lowercase();
    if normalized.is_empty() {
        return false;
    }
    normalized == "error"
        || normalized.ends_with(".failed")
        || normalized.ends_with("/failed")
        || normalized.contains("execution.error")
        || normalized.contains("response.error")
}

fn failure_message(primary: &Value, fallback: Option<&Value>) -> String {
    extract_string(primary, &["message", "detail", "error", "reason"])
        .or_else(|| {
            fallback
                .and_then(|value| extract_string(value, &["message", "detail", "error", "reason"]))
        })
        .unwrap_or_else(|| "Codex execution failed".to_string())
}

fn extract_assistant_delta(
    event_type: &str,
    value: &Value,
    state: &mut CodexJsonlState,
) -> Option<String> {
    let normalized_type = event_type.to_ascii_lowercase();
    let item_type = value
        .get("item")
        .and_then(|item| item.get("type"))
        .and_then(Value::as_str)
        .map(|item| item.trim().to_ascii_lowercase())
        .unwrap_or_default();
    let item_role = value
        .get("item")
        .and_then(|item| item.get("role"))
        .and_then(Value::as_str)
        .map(|item| item.trim().to_ascii_lowercase())
        .unwrap_or_default();
    if normalized_type.contains("command")
        || normalized_type.contains("tool")
        || normalized_type.contains("mcp")
        || normalized_type.contains("reasoning")
    {
        return None;
    }

    let assistant_like = normalized_type.contains("assistant")
        || normalized_type.contains("output_text")
        || normalized_type.contains("agent_message")
        || normalized_type == "item.completed"
        || matches!(
            item_type.as_str(),
            "agent_message"
                | "agentmessage"
                | "assistant_message"
                | "assistantmessage"
                | "output_message"
        );

    let role = extract_string(value, &["role"]);
    let role_is_assistant = role
        .as_deref()
        .map(|item| item.eq_ignore_ascii_case("assistant"))
        .unwrap_or(false)
        || item_role == "assistant";
    let message_like_assistant =
        (normalized_type.contains("message") || item_type == "message") && role_is_assistant;
    if !assistant_like && !role_is_assistant && !message_like_assistant {
        return None;
    }

    if let Some(delta) = extract_string(value, &["delta", "text_delta", "output_text_delta"]) {
        if !delta.trim().is_empty() {
            state.assistant_text.push_str(&delta);
            return Some(delta);
        }
    }

    if let Some(content_delta) = extract_content_delta(value) {
        if !content_delta.trim().is_empty() {
            state.assistant_text.push_str(&content_delta);
            return Some(content_delta);
        }
    }

    let full_text = extract_string(value, &["text", "output_text", "outputText", "message"])
        .or_else(|| extract_content_text(value))
        .map(|item| item.replace("\r\n", "\n"));
    let Some(full_text) = full_text else {
        return None;
    };
    let normalized = full_text.trim();
    if normalized.is_empty() {
        return None;
    }

    let delta = if let Some(remainder) = normalized.strip_prefix(&state.assistant_text) {
        remainder.to_string()
    } else if normalized == state.assistant_text {
        String::new()
    } else {
        normalized.to_string()
    };
    state.assistant_text = normalized.to_string();
    if delta.is_empty() {
        None
    } else {
        Some(delta)
    }
}

fn discover_session_id(value: &Value) -> Option<String> {
    if let Some(session_id) = extract_string(
        value,
        &[
            "thread_id",
            "threadId",
            "thread",
            "session_id",
            "sessionId",
            "session",
            "conversation_id",
            "conversationId",
            "conversation",
        ],
    ) {
        return normalize_session_id(session_id);
    }

    let event_type = event_type(value, None).to_ascii_lowercase();
    if event_type.contains("thread")
        || event_type.contains("session")
        || event_type.contains("conversation")
    {
        if let Some(id) = value.get("id").and_then(Value::as_str).map(str::to_string) {
            return normalize_session_id(id);
        }
        if let Some(id) = value
            .get("thread")
            .and_then(|item| item.get("id"))
            .and_then(Value::as_str)
            .map(str::to_string)
        {
            return normalize_session_id(id);
        }
    }

    None
}

fn normalize_session_id(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }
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

fn extract_content_delta(value: &Value) -> Option<String> {
    let content = value
        .get("content")
        .or_else(|| value.get("output"))
        .or_else(|| value.get("item")?.get("content"))?;
    extract_delta_from_content(content)
}

fn extract_delta_from_content(content: &Value) -> Option<String> {
    match content {
        Value::Array(items) => items
            .iter()
            .find_map(extract_delta_from_content)
            .map(|item| item.trim().to_string())
            .filter(|item| !item.is_empty()),
        Value::Object(map) => {
            let kind = map
                .get("type")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_ascii_lowercase();
            if kind.contains("delta") {
                for key in ["delta", "text", "output_text"] {
                    if let Some(value) = map.get(key).and_then(Value::as_str) {
                        let trimmed = value.trim();
                        if !trimmed.is_empty() {
                            return Some(trimmed.to_string());
                        }
                    }
                }
            }
            for value in map.values() {
                if let Some(delta) = extract_delta_from_content(value) {
                    return Some(delta);
                }
            }
            None
        }
        _ => None,
    }
}

fn extract_content_text(value: &Value) -> Option<String> {
    let content = value
        .get("content")
        .or_else(|| value.get("output"))
        .or_else(|| value.get("item")?.get("content"))?;
    extract_text_from_content(content)
}

fn extract_text_from_content(content: &Value) -> Option<String> {
    match content {
        Value::Array(items) => {
            let mut parts = Vec::new();
            for item in items {
                if let Some(text) = extract_text_from_content(item) {
                    parts.push(text);
                }
            }
            if parts.is_empty() {
                None
            } else {
                Some(parts.join(""))
            }
        }
        Value::Object(map) => {
            for key in ["text", "output_text", "content", "value", "message"] {
                if let Some(value) = map.get(key).and_then(Value::as_str) {
                    let trimmed = value.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
            for value in map.values() {
                if let Some(text) = extract_text_from_content(value) {
                    return Some(text);
                }
            }
            None
        }
        _ => None,
    }
}

fn extract_string(root: &Value, keys: &[&str]) -> Option<String> {
    match root {
        Value::Object(map) => {
            for key in keys {
                if let Some(value) = map.get(*key).and_then(Value::as_str) {
                    let trimmed = value.trim();
                    if !trimmed.is_empty() {
                        return Some(trimmed.to_string());
                    }
                }
            }
            for value in map.values() {
                if let Some(candidate) = extract_string(value, keys) {
                    return Some(candidate);
                }
            }
            None
        }
        Value::Array(items) => items.iter().find_map(|item| extract_string(item, keys)),
        _ => None,
    }
}

fn extract_i64(root: &Value, keys: &[&str]) -> Option<i64> {
    match root {
        Value::Object(map) => {
            for key in keys {
                if let Some(value) = map.get(*key).and_then(Value::as_i64) {
                    return Some(value);
                }
            }
            for value in map.values() {
                if let Some(candidate) = extract_i64(value, keys) {
                    return Some(candidate);
                }
            }
            None
        }
        Value::Array(items) => items.iter().find_map(|item| extract_i64(item, keys)),
        _ => None,
    }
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

fn truncate_value(value: &Value, max_chars: usize) -> Value {
    match value {
        Value::String(text) => Value::String(truncate_text(text, max_chars)),
        Value::Array(items) => Value::Array(
            items
                .iter()
                .take(64)
                .map(|item| truncate_value(item, max_chars))
                .collect(),
        ),
        Value::Object(map) => Value::Object(
            map.iter()
                .take(64)
                .map(|(key, value)| (key.clone(), truncate_value(value, max_chars)))
                .collect(),
        ),
        other => other.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_text_delta_event() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"type":"response.output_text.delta","delta":"Hello"}"#,
            &mut state,
        );
        assert_eq!(event.chunks.len(), 1);
        assert!(matches!(
            event.chunks[0],
            ProviderChunk::TextDelta(ref delta) if delta == "Hello"
        ));
        assert!(!event.completion);
        assert!(event.failure.is_none());
    }

    #[test]
    fn parse_full_text_as_incremental_delta() {
        let mut state = CodexJsonlState::default();
        let first = parse_jsonl_line(r#"{"type":"assistant_message","text":"Hello"}"#, &mut state);
        let second = parse_jsonl_line(
            r#"{"type":"assistant_message","text":"Hello world"}"#,
            &mut state,
        );
        assert!(matches!(
            first.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == "Hello"
        ));
        assert!(matches!(
            second.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == " world"
        ));
    }

    #[test]
    fn discover_session_from_thread_event() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"type":"thread.started","thread":{"id":"12345678-abcd-efgh-ijkl-1234567890ab"}}"#,
            &mut state,
        );
        assert_eq!(
            event.discovered_session_id.as_deref(),
            Some("12345678-abcd-efgh-ijkl-1234567890ab")
        );
        assert_eq!(
            state.session_id(),
            Some("12345678-abcd-efgh-ijkl-1234567890ab")
        );
    }

    #[test]
    fn mark_completion_event() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(r#"{"type":"response.completed"}"#, &mut state);
        assert!(event.completion);
    }

    #[test]
    fn mark_failure_event() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(r#"{"type":"response.error","message":"boom"}"#, &mut state);
        assert_eq!(event.failure.as_deref(), Some("boom"));
    }

    #[test]
    fn parse_item_completed_agent_message_text() {
        let mut state = CodexJsonlState::default();
        let first = parse_jsonl_line(
            r#"{"type":"item.completed","item":{"type":"agent_message","text":"先做检查"}}"#,
            &mut state,
        );
        assert!(matches!(
            first.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == "先做检查"
        ));

        let second = parse_jsonl_line(
            r#"{"type":"item.completed","item":{"type":"agent_message","text":"先做检查，然后继续执行"}}"#,
            &mut state,
        );
        assert!(matches!(
            second.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == "，然后继续执行"
        ));
    }

    #[test]
    fn parse_wrapped_event_with_root_item_text() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"event":{"type":"item.completed"},"item":{"type":"assistant_message","text":"wrapped reply"}}"#,
            &mut state,
        );
        assert!(matches!(
            event.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == "wrapped reply"
        ));
    }

    #[test]
    fn preserve_delta_event_as_provider_event_when_text_missing() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"type":"response.output_text.delta","meta":{"id":"x"}}"#,
            &mut state,
        );
        assert!(event
            .chunks
            .iter()
            .any(|chunk| matches!(chunk, ProviderChunk::ProviderEvent { .. })));
    }

    #[test]
    fn parse_message_event_with_assistant_role() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"type":"message.completed","item":{"type":"message","role":"assistant","message":"done"}}"#,
            &mut state,
        );
        assert!(matches!(
            event.chunks.first(),
            Some(ProviderChunk::TextDelta(delta)) if delta == "done"
        ));
    }

    #[test]
    fn ignore_message_event_with_user_role() {
        let mut state = CodexJsonlState::default();
        let event = parse_jsonl_line(
            r#"{"type":"message.completed","item":{"type":"message","role":"user","message":"hello"}}"#,
            &mut state,
        );
        assert!(!event
            .chunks
            .iter()
            .any(|chunk| matches!(chunk, ProviderChunk::TextDelta(_))));
    }
}
