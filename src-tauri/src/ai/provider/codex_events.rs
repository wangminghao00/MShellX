use serde_json::{json, Value};

use crate::ai::models::ProviderChunk;

#[derive(Debug, Clone, Default)]
pub struct CodexEventState {
    assistant_text: String,
    thread_id: Option<String>,
    turn_id: Option<String>,
}

impl CodexEventState {
    pub fn bind_thread(&mut self, thread_id: String) {
        self.thread_id = Some(thread_id);
    }

    pub fn bind_turn(&mut self, turn_id: String) {
        self.turn_id = Some(turn_id);
        self.assistant_text.clear();
    }
}

#[derive(Debug, Clone)]
pub struct CodexNotificationResult {
    pub chunks: Vec<ProviderChunk>,
    pub completion: Option<CodexTurnCompletion>,
}

impl CodexNotificationResult {
    fn empty() -> Self {
        Self {
            chunks: Vec::new(),
            completion: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CodexTurnCompletion {
    Completed,
    Interrupted,
    Failed(String),
}

pub fn map_notification(
    method: &str,
    params: &Value,
    state: &mut CodexEventState,
) -> CodexNotificationResult {
    if !matches_active_context(params, state) {
        return CodexNotificationResult::empty();
    }

    match method {
        "thread/started" => event_only(provider_event(
            "session",
            "已创建 Codex 会话",
            session_label(params),
            params,
        )),
        "thread/status/changed" => event_only(provider_event(
            "session",
            "Codex 会话状态更新",
            read_first_string(params, &["status"]).unwrap_or_else(|| truncate_json(params)),
            params,
        )),
        "turn/started" => event_only(provider_event(
            "task",
            "开始新一轮对话",
            turn_label(params),
            params,
        )),
        "turn/plan/updated" => event_only(provider_event(
            "plan",
            "任务计划已更新",
            plan_label(params),
            params,
        )),
        "item/agentMessage/delta" => text_delta(params["delta"].as_str(), state),
        "item/plan/delta" => event_only(provider_event(
            "plan",
            "计划增量更新",
            read_first_string(params, &["delta"]).unwrap_or_else(|| truncate_json(params)),
            params,
        )),
        "item/reasoning/summaryTextDelta" | "item/reasoning/textDelta" => event_only(
            provider_event(
                "reasoning",
                "Codex 正在推理",
                read_first_string(params, &["delta"]).unwrap_or_else(|| truncate_json(params)),
                params,
            ),
        ),
        "item/commandExecution/outputDelta" | "command/exec/outputDelta" => event_only(
            provider_event(
                "command",
                "命令输出增量",
                read_first_string(params, &["delta"]).unwrap_or_else(|| truncate_json(params)),
                params,
            ),
        ),
        "item/commandExecution/terminalInteraction" => event_only(provider_event(
            "command",
            "命令等待终端交互",
            read_first_string(params, &["stdin"]).unwrap_or_else(|| truncate_json(params)),
            params,
        )),
        "item/mcpToolCall/progress" => event_only(provider_event(
            "mcp",
            "MCP 工具进度",
            read_first_string(params, &["message"]).unwrap_or_else(|| truncate_json(params)),
            params,
        )),
        "item/started" => item_started(params, state),
        "item/completed" => item_completed(params, state),
        "error" => event_only(provider_event(
            "error",
            "Codex 运行错误",
            error_label(params),
            params,
        )),
        "configWarning" => event_only(provider_event(
            "warning",
            "Codex 配置告警",
            read_first_string(params, &["message"]).unwrap_or_else(|| truncate_json(params)),
            params,
        )),
        "mcpServer/startupStatus/updated" => event_only(provider_event(
            "mcp",
            "MCP 服务状态更新",
            mcp_status_label(params),
            params,
        )),
        "model/rerouted" => event_only(provider_event(
            "provider",
            "Codex 已切换模型",
            truncate_json(params),
            params,
        )),
        "turn/completed" => turn_completed(params),
        _ => event_only(provider_event("provider", method, truncate_json(params), params)),
    }
}

fn text_delta(delta: Option<&str>, state: &mut CodexEventState) -> CodexNotificationResult {
    let Some(delta) = delta.map(str::trim).filter(|value| !value.is_empty()) else {
        return CodexNotificationResult::empty();
    };
    state.assistant_text.push_str(delta);
    CodexNotificationResult {
        chunks: vec![ProviderChunk::TextDelta(delta.to_string())],
        completion: None,
    }
}

fn item_started(params: &Value, _state: &mut CodexEventState) -> CodexNotificationResult {
    let item = params.get("item").unwrap_or(params);
    let item_type = item["type"].as_str().unwrap_or_default();
    if matches!(item_type, "userMessage" | "agentMessage") {
        return CodexNotificationResult::empty();
    }
    event_only(provider_event(
        item_category(item_type),
        item_started_title(item_type),
        item_detail(item),
        params,
    ))
}

fn item_completed(params: &Value, state: &mut CodexEventState) -> CodexNotificationResult {
    let item = params.get("item").unwrap_or(params);
    let item_type = item["type"].as_str().unwrap_or_default();
    if item_type == "agentMessage" {
        return completed_agent_message(item, params, state);
    }
    event_only(provider_event(
        item_category(item_type),
        item_completed_title(item_type),
        item_detail(item),
        params,
    ))
}

fn completed_agent_message(
    item: &Value,
    params: &Value,
    state: &mut CodexEventState,
) -> CodexNotificationResult {
    if item["phase"].as_str() == Some("commentary") {
        let detail = item["text"]
            .as_str()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| truncate_json(item));
        return event_only(provider_event(
            "commentary",
            "Codex 进度说明",
            detail,
            params,
        ));
    }

    let Some(text) = item["text"].as_str().map(str::trim).filter(|value| !value.is_empty()) else {
        return CodexNotificationResult::empty();
    };
    let next = text.replace("\r\n", "\n");
    let delta = if let Some(remainder) = next.strip_prefix(&state.assistant_text) {
        remainder.to_string()
    } else if next == state.assistant_text {
        String::new()
    } else {
        next.clone()
    };
    state.assistant_text = next;
    if delta.is_empty() {
        CodexNotificationResult::empty()
    } else {
        CodexNotificationResult {
            chunks: vec![ProviderChunk::TextDelta(delta)],
            completion: None,
        }
    }
}

fn turn_completed(params: &Value) -> CodexNotificationResult {
    let mut result = CodexNotificationResult::empty();
    result.chunks.push(provider_event(
        "metrics",
        "本轮对话已完成",
        usage_label(params),
        params,
    ));

    let status = params["turn"]["status"]
        .as_str()
        .or_else(|| params["status"].as_str())
        .unwrap_or_default();
    result.completion = match status {
        "completed" => Some(CodexTurnCompletion::Completed),
        "interrupted" => Some(CodexTurnCompletion::Interrupted),
        "failed" => Some(CodexTurnCompletion::Failed(
            params["turn"]["error"]["message"]
                .as_str()
                .or_else(|| params["error"]["message"].as_str())
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .unwrap_or("Codex turn failed")
                .to_string(),
        )),
        _ => None,
    };
    result
}

fn provider_event(category: &str, title: &str, detail: String, params: &Value) -> ProviderChunk {
    ProviderChunk::ProviderEvent {
        category: category.to_string(),
        title: title.to_string(),
        detail,
        data: truncate_value(params, 4000),
    }
}

fn event_only(chunk: ProviderChunk) -> CodexNotificationResult {
    CodexNotificationResult {
        chunks: vec![chunk],
        completion: None,
    }
}

fn matches_active_context(params: &Value, state: &CodexEventState) -> bool {
    if let Some(thread_id) = state.thread_id.as_deref() {
        if let Some(value) = read_first_string(params, &["threadId"]) {
            if !value.is_empty() && value != thread_id {
                return false;
            }
        }
    }
    if let Some(turn_id) = state.turn_id.as_deref() {
        if let Some(value) = read_first_string(params, &["turnId"]) {
            if !value.is_empty() && value != turn_id {
                return false;
            }
        }
    }
    true
}

fn item_category(item_type: &str) -> &str {
    match item_type {
        "commandExecution" | "fileChange" => "command",
        "mcpToolCall" => "mcp",
        "reasoning" => "reasoning",
        "plan" => "plan",
        _ => "provider",
    }
}

fn item_started_title(item_type: &str) -> &str {
    match item_type {
        "commandExecution" => "开始执行命令",
        "fileChange" => "开始写入文件",
        "mcpToolCall" => "开始调用 MCP 工具",
        "reasoning" => "开始推理",
        "plan" => "开始生成计划",
        _ => "Codex 项开始执行",
    }
}

fn item_completed_title(item_type: &str) -> &str {
    match item_type {
        "commandExecution" => "命令执行完成",
        "fileChange" => "文件变更完成",
        "mcpToolCall" => "MCP 工具执行完成",
        "reasoning" => "推理完成",
        "plan" => "计划更新完成",
        _ => "Codex 项执行完成",
    }
}

fn item_detail(item: &Value) -> String {
    let item_type = item["type"].as_str().unwrap_or_default();
    match item_type {
        "commandExecution" => command_label(item),
        "fileChange" => file_change_label(item),
        "mcpToolCall" => mcp_tool_label(item),
        "reasoning" => reasoning_label(item),
        "plan" => item["text"]
            .as_str()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| truncate_json(item)),
        _ => truncate_json(item),
    }
}

fn command_label(item: &Value) -> String {
    let command = item["command"]
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| truncate_json(item));
    let status = item["status"].as_str().unwrap_or_default();
    let exit_code = item["exitCode"]
        .as_i64()
        .map(|value| format!("exit={value}"))
        .unwrap_or_default();
    join_non_empty([Some(command), non_empty(status), non_empty(&exit_code)])
}

fn file_change_label(item: &Value) -> String {
    let count = item["changes"]
        .as_array()
        .map(|items| items.len())
        .unwrap_or_default();
    let status = item["status"].as_str().unwrap_or_default();
    join_non_empty([
        Some(format!("{count} 个文件变更")),
        non_empty(status),
        item["changes"]
            .as_array()
            .and_then(|items| items.first())
            .and_then(|change| change["path"].as_str())
            .map(str::to_string),
    ])
}

fn mcp_tool_label(item: &Value) -> String {
    let tool = item["tool"].as_str().unwrap_or_default();
    let server = item["server"].as_str().unwrap_or_default();
    let status = item["status"].as_str().unwrap_or_default();
    join_non_empty([non_empty(tool), non_empty(server), non_empty(status)])
}

fn reasoning_label(item: &Value) -> String {
    if let Some(summary) = item["summary"].as_array() {
        let joined = summary
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        if !joined.is_empty() {
            return truncate_text(&joined, 600);
        }
    }
    truncate_json(item)
}

fn session_label(params: &Value) -> String {
    params["thread"]
        .get("id")
        .and_then(Value::as_str)
        .or_else(|| params["threadId"].as_str())
        .map(short_identifier)
        .map(|value| format!("session {value}"))
        .unwrap_or_else(|| truncate_json(params))
}

fn turn_label(params: &Value) -> String {
    params["turn"]
        .get("id")
        .and_then(Value::as_str)
        .or_else(|| params["turnId"].as_str())
        .map(short_identifier)
        .map(|value| format!("turn {value}"))
        .unwrap_or_else(|| truncate_json(params))
}

fn plan_label(params: &Value) -> String {
    let count = params["plan"]
        .as_array()
        .map(|items| items.len())
        .unwrap_or_default();
    let explanation = params["explanation"]
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or_default();
    join_non_empty([
        Some(format!("{count} 个计划步骤")),
        non_empty(explanation),
    ])
}

fn error_label(params: &Value) -> String {
    let message = params["error"]["message"]
        .as_str()
        .or_else(|| params["message"].as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("Codex 返回未知错误");
    let retry = if params["willRetry"].as_bool().unwrap_or(false) {
        "将自动重试"
    } else {
        ""
    };
    join_non_empty([Some(message.to_string()), non_empty(retry)])
}

fn mcp_status_label(params: &Value) -> String {
    join_non_empty([
        read_first_string(params, &["name"]),
        read_first_string(params, &["status"]),
        read_first_string(params, &["error"]),
    ])
}

fn usage_label(params: &Value) -> String {
    let usage = params["turn"]
        .get("usage")
        .and_then(Value::as_object)
        .or_else(|| params["usage"].as_object());
    let Some(usage) = usage else {
        return turn_label(params);
    };
    let input = usage
        .get("inputTokens")
        .and_then(Value::as_i64)
        .map(|value| format!("输入 {value}"));
    let output = usage
        .get("outputTokens")
        .and_then(Value::as_i64)
        .map(|value| format!("输出 {value}"));
    let cached = usage
        .get("cachedInputTokens")
        .and_then(Value::as_i64)
        .map(|value| format!("缓存 {value}"));
    let label = join_non_empty([input, output, cached]);
    if label.is_empty() {
        turn_label(params)
    } else {
        label
    }
}

fn join_non_empty<I>(items: I) -> String
where
    I: IntoIterator<Item = Option<String>>,
{
    items
        .into_iter()
        .flatten()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>()
        .join(" · ")
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn read_first_string(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter()
        .find_map(|key| value[*key].as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn short_identifier(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.chars().count() <= 18 {
        return trimmed.to_string();
    }
    let start = trimmed.chars().take(8).collect::<String>();
    let end = trimmed
        .chars()
        .rev()
        .take(6)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<String>();
    format!("{start}…{end}")
}

fn truncate_json(value: &Value) -> String {
    truncate_text(
        &serde_json::to_string(value).unwrap_or_else(|_| value.to_string()),
        600,
    )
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

#[allow(dead_code)]
fn raw_event(method: &str, params: &Value) -> ProviderChunk {
    ProviderChunk::ProviderEvent {
        category: "provider".to_string(),
        title: method.to_string(),
        detail: truncate_json(params),
        data: json!({
            "method": method,
            "params": truncate_value(params, 4000),
        }),
    }
}
