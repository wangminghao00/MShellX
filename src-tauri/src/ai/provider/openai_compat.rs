use std::collections::BTreeMap;

use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio_stream::wrappers::UnboundedReceiverStream;

use crate::ai::models::{
    LlmMessage, LlmToolCall, ProviderChatRequest, ProviderChunk, ProviderStream, ToolSchema,
};
use crate::errors::{AppError, Result};

pub async fn stream_chat(
    client: reqwest::Client,
    base_url: String,
    api_key: Option<String>,
    request: ProviderChatRequest,
) -> Result<ProviderStream> {
    let url = format!("{}/v1/chat/completions", base_url.trim_end_matches('/'));
    let headers = bearer_headers(api_key.as_deref())?;
    let payload = json!({
        "model": request.model,
        "messages": openai_messages(&request.prompt, &request.messages),
        "tools": if request.tool_schema.is_empty() {
            Value::Null
        } else {
            json!(openai_tools(&request.tool_schema))
        },
        "stream": true,
    });
    let response = client
        .post(url)
        .headers(headers)
        .json(&payload)
        .send()
        .await
        .map_err(|error| {
            AppError::Other(format!("OpenAI-compatible chat request failed: {error}"))
        })?;
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(AppError::Other(format!(
            "OpenAI-compatible chat returned {}: {}",
            status,
            truncate(&body)
        )));
    }

    let (tx, rx) = mpsc::unbounded_channel();
    tokio::spawn(async move {
        let mut buffer = String::new();
        let mut stream = response.bytes_stream();
        let mut state = StreamedChatState::default();

        while let Some(next) = stream.next().await {
            let bytes = match next {
                Ok(bytes) => bytes,
                Err(error) => {
                    let _ = tx.send(ProviderChunk::Error(format!(
                        "Read OpenAI-compatible chat stream failed: {error}"
                    )));
                    return;
                }
            };
            buffer.push_str(&String::from_utf8_lossy(&bytes));
            while let Some(frame) = drain_next_sse_event(&mut buffer) {
                if frame.data.trim().is_empty() {
                    continue;
                }
                if frame.data.trim() == "[DONE]" {
                    if let Err(error) = state.finish_all_pending(&tx) {
                        let _ = tx.send(ProviderChunk::Error(error.to_string()));
                        return;
                    }
                    let _ = tx.send(ProviderChunk::Completed);
                    return;
                }
                let value = match serde_json::from_str::<Value>(&frame.data) {
                    Ok(value) => value,
                    Err(error) => {
                        let _ = tx.send(ProviderChunk::Error(format!(
                            "Decode OpenAI-compatible SSE payload failed: {error}"
                        )));
                        return;
                    }
                };
                if let Err(error) = process_openai_stream_event(&value, &mut state, &tx) {
                    let _ = tx.send(ProviderChunk::Error(error.to_string()));
                    return;
                }
            }
        }

        if let Err(error) = state.finish_all_pending(&tx) {
            let _ = tx.send(ProviderChunk::Error(error.to_string()));
            return;
        }
        let _ = tx.send(ProviderChunk::Completed);
    });

    Ok(Box::pin(UnboundedReceiverStream::new(rx)))
}

pub async fn embed(
    client: &reqwest::Client,
    base_url: &str,
    api_key: Option<&str>,
    model: &str,
    inputs: &[String],
) -> Result<Vec<Vec<f32>>> {
    let url = format!("{}/v1/embeddings", base_url.trim_end_matches('/'));
    let headers = bearer_headers(api_key)?;
    let value = client
        .post(url)
        .headers(headers)
        .json(&json!({
            "model": model,
            "input": inputs,
        }))
        .send()
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "OpenAI-compatible embeddings request failed: {error}"
            ))
        })?
        .json::<Value>()
        .await
        .map_err(|error| {
            AppError::InvalidPayload(format!("Decode embedding response failed: {error}"))
        })?;

    value["data"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .map(|item| json_array_to_f32(&item["embedding"]))
                .collect::<Result<Vec<_>>>()
        })
        .transpose()?
        .filter(|items| !items.is_empty())
        .ok_or_else(|| AppError::InvalidPayload("Embedding response missing vectors".to_string()))
}

fn bearer_headers(api_key: Option<&str>) -> Result<HeaderMap> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if let Some(api_key) = api_key.map(str::trim).filter(|value| !value.is_empty()) {
        let value = HeaderValue::from_str(&format!("Bearer {api_key}")).map_err(|error| {
            AppError::Other(format!("Build Authorization header failed: {error}"))
        })?;
        headers.insert(AUTHORIZATION, value);
    }
    Ok(headers)
}

fn openai_messages(prompt: &str, messages: &[LlmMessage]) -> Vec<Value> {
    let mut result = Vec::new();
    if !prompt.trim().is_empty() {
        result.push(json!({
            "role": "system",
            "content": prompt.trim(),
        }));
    }

    result.extend(messages.iter().filter_map(|message| {
        if message.role == "system" {
            if message.content.trim().is_empty() {
                return None;
            }
            return Some(json!({
                "role": "system",
                "content": message.content,
            }));
        }

        if message.role == "tool" {
            return message.tool_call_id.as_ref().map(|tool_call_id| {
                json!({
                    "role": "tool",
                    "tool_call_id": tool_call_id,
                    "content": normalize_tool_message_content(message),
                })
            });
        }

        if message.role == "assistant" && !message.tool_calls.is_empty() {
            let mut value = json!({
                "role": "assistant",
                "tool_calls": message
                    .tool_calls
                    .iter()
                    .map(openai_tool_call_message)
                    .collect::<Vec<_>>(),
            });
            value["content"] = if message.content.trim().is_empty() {
                Value::Null
            } else {
                json!(message.content)
            };
            return Some(value);
        }

        if message.content.trim().is_empty() {
            return None;
        }

        Some(json!({
            "role": message.role,
            "content": message.content,
        }))
    }));

    result
}

fn openai_tools(tools: &[ToolSchema]) -> Vec<Value> {
    tools
        .iter()
        .map(|tool| {
            json!({
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.input_schema,
                },
            })
        })
        .collect()
}

fn openai_tool_call_message(call: &LlmToolCall) -> Value {
    json!({
        "id": call.id,
        "type": "function",
        "function": {
            "name": call.name,
            "arguments": serde_json::to_string(&call.arguments).unwrap_or_else(|_| "{}".to_string()),
        },
    })
}

fn normalize_tool_message_content(message: &LlmMessage) -> String {
    if message.content.trim().is_empty() {
        if message.is_error {
            "{\"error\":true}".to_string()
        } else {
            "{}".to_string()
        }
    } else {
        message.content.clone()
    }
}

fn process_openai_stream_event(
    value: &Value,
    state: &mut StreamedChatState,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
) -> Result<()> {
    if let Some(choices) = value["choices"].as_array() {
        for choice in choices {
            let delta = &choice["delta"];
            let content_delta = extract_text_content(&delta["content"]);
            if !content_delta.is_empty() {
                state.push_text_delta(content_delta, tx);
            }

            if let Some(tool_calls) = delta["tool_calls"].as_array() {
                for (fallback_index, tool_call) in tool_calls.iter().enumerate() {
                    let index = tool_call["index"]
                        .as_u64()
                        .map(|value| value as usize)
                        .unwrap_or(fallback_index);
                    let id = tool_call["id"].as_str().map(ToOwned::to_owned);
                    let name = tool_call["function"]["name"]
                        .as_str()
                        .map(ToOwned::to_owned);
                    let arguments_delta = tool_call["function"]["arguments"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    state.push_tool_delta(index, id, name, arguments_delta);
                }
            }

            if choice["finish_reason"].as_str().is_some() {
                state.finish_all_pending(tx)?;
            }
        }
    }
    Ok(())
}

fn extract_text_content(value: &Value) -> String {
    match value {
        Value::String(text) => text.to_string(),
        Value::Array(items) => items
            .iter()
            .filter_map(|item| {
                item["text"]
                    .as_str()
                    .or_else(|| item["content"].as_str())
                    .or_else(|| item["refusal"].as_str())
            })
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn drain_next_sse_event(buffer: &mut String) -> Option<SseEventFrame> {
    *buffer = buffer.replace("\r\n", "\n");
    let separator = buffer.find("\n\n")?;
    let frame = buffer[..separator].to_string();
    buffer.drain(..separator + 2);
    Some(parse_sse_event_frame(&frame))
}

fn parse_sse_event_frame(frame: &str) -> SseEventFrame {
    let mut event = None;
    let mut data_lines = Vec::new();
    for line in frame.lines() {
        if let Some(value) = line.strip_prefix("event:") {
            event = Some(value.trim().to_string());
        } else if let Some(value) = line.strip_prefix("data:") {
            data_lines.push(value.trim_start().to_string());
        }
    }
    SseEventFrame {
        _event: event,
        data: data_lines.join("\n"),
    }
}

#[derive(Debug, Default)]
struct StreamedChatState {
    tool_drafts: BTreeMap<usize, ToolCallDraft>,
    finished_tools: BTreeMap<usize, LlmToolCall>,
}

impl StreamedChatState {
    fn push_text_delta(&mut self, delta: String, tx: &mpsc::UnboundedSender<ProviderChunk>) {
        if !delta.is_empty() {
            let _ = tx.send(ProviderChunk::TextDelta(delta));
        }
    }

    fn push_tool_delta(
        &mut self,
        index: usize,
        id: Option<String>,
        name: Option<String>,
        arguments_delta: String,
    ) {
        if self.finished_tools.contains_key(&index) {
            return;
        }

        let draft = self.tool_drafts.entry(index).or_default();
        if let Some(id) = id {
            draft.id = Some(id);
        }
        if let Some(name) = name {
            draft.name = Some(name);
        }
        if !arguments_delta.is_empty() {
            draft.arguments.push_str(&arguments_delta);
        }
    }

    fn finish_all_pending(&mut self, tx: &mpsc::UnboundedSender<ProviderChunk>) -> Result<()> {
        let indexes = self.tool_drafts.keys().copied().collect::<Vec<_>>();
        for index in indexes {
            self.finish_tool(index, tx)?;
        }
        Ok(())
    }

    fn finish_tool(
        &mut self,
        index: usize,
        tx: &mpsc::UnboundedSender<ProviderChunk>,
    ) -> Result<()> {
        if self.finished_tools.contains_key(&index) {
            return Ok(());
        }
        let Some(draft) = self.tool_drafts.remove(&index) else {
            return Ok(());
        };
        let name = draft.name.ok_or_else(|| {
            AppError::InvalidPayload(format!(
                "OpenAI-compatible tool call at index {index} is missing a function name"
            ))
        })?;
        let call = LlmToolCall {
            id: draft.id.unwrap_or_else(|| format!("tool-call-{index}")),
            name,
            arguments: parse_tool_arguments(Some(draft.arguments.as_str()))?,
        };
        self.finished_tools.insert(index, call.clone());
        let _ = tx.send(ProviderChunk::ToolCall(call));
        Ok(())
    }
}

#[derive(Debug, Default)]
struct ToolCallDraft {
    id: Option<String>,
    name: Option<String>,
    arguments: String,
}

#[derive(Debug, Default)]
struct SseEventFrame {
    _event: Option<String>,
    data: String,
}

fn parse_tool_arguments(raw: Option<&str>) -> Result<Value> {
    let Some(raw) = raw.map(str::trim) else {
        return Ok(json!({}));
    };
    if raw.is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_str::<Value>(raw).map_err(|error| {
        AppError::InvalidPayload(format!("Decode tool arguments JSON failed: {error}"))
    })
}

fn json_array_to_f32(value: &Value) -> Result<Vec<f32>> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .map(|item| item.as_f64().unwrap_or_default() as f32)
                .collect::<Vec<_>>()
        })
        .filter(|items| !items.is_empty())
        .ok_or_else(|| AppError::InvalidPayload("Embedding vector is missing".to_string()))
}

fn truncate(value: &str) -> String {
    let mut chars = value.trim().chars();
    let shortened = chars.by_ref().take(280).collect::<String>();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::openai_messages;
    use crate::ai::models::LlmMessage;

    #[test]
    fn prepends_system_prompt_to_openai_messages() {
        let messages = openai_messages(
            "Respond in Chinese.",
            &[LlmMessage {
                role: "user".to_string(),
                content: "你好".to_string(),
                tool_calls: Vec::new(),
                tool_call_id: None,
                tool_name: None,
                is_error: false,
            }],
        );

        assert_eq!(messages[0]["role"], json!("system"));
        assert_eq!(messages[0]["content"], json!("Respond in Chinese."));
        assert_eq!(messages[1]["role"], json!("user"));
    }
}
