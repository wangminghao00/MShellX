use std::collections::BTreeMap;

use futures_util::StreamExt;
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
    request: ProviderChatRequest,
) -> Result<ProviderStream> {
    let url = format!("{}/api/chat", base_url.trim_end_matches('/'));
    let payload = json!({
        "model": request.model,
        "messages": ollama_messages(&request.prompt, &request.messages),
        "tools": if request.tool_schema.is_empty() {
            Value::Null
        } else {
            json!(openai_tools(&request.tool_schema))
        },
        "stream": true,
    });
    let response = client
        .post(url)
        .json(&payload)
        .send()
        .await
        .map_err(|error| AppError::Other(format!("Ollama chat request failed: {error}")))?;
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(AppError::Other(format!(
            "Ollama chat returned {}: {}",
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
                        "Read Ollama chat stream failed: {error}"
                    )));
                    return;
                }
            };
            buffer.push_str(&String::from_utf8_lossy(&bytes));
            while let Some(line) = drain_next_ndjson_line(&mut buffer) {
                if line.is_empty() {
                    continue;
                }
                let value = match serde_json::from_str::<Value>(&line) {
                    Ok(value) => value,
                    Err(error) => {
                        let _ = tx.send(ProviderChunk::Error(format!(
                            "Decode Ollama stream payload failed: {error}"
                        )));
                        return;
                    }
                };
                if let Err(error) = process_ollama_stream_event(&value, &mut state, &tx) {
                    let _ = tx.send(ProviderChunk::Error(error.to_string()));
                    return;
                }
                if value["done"].as_bool().unwrap_or(false) {
                    if let Err(error) = state.finish_all_pending(&tx) {
                        let _ = tx.send(ProviderChunk::Error(error.to_string()));
                        return;
                    }
                    let _ = tx.send(ProviderChunk::Completed);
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
    model: &str,
    inputs: &[String],
) -> Result<Vec<Vec<f32>>> {
    let payload = json!({
        "model": model,
        "input": inputs,
    });
    let first_url = format!("{}/api/embed", base_url.trim_end_matches('/'));
    match client.post(&first_url).json(&payload).send().await {
        Ok(response) if response.status().is_success() => {
            let value = response.json::<Value>().await.map_err(|error| {
                AppError::InvalidPayload(format!(
                    "Decode Ollama embedding response failed: {error}"
                ))
            })?;
            extract_ollama_embeddings(&value)
        }
        _ => {
            let fallback_url = format!("{}/api/embeddings", base_url.trim_end_matches('/'));
            let value = client
                .post(&fallback_url)
                .json(&payload)
                .send()
                .await
                .map_err(|error| {
                    AppError::Other(format!("Ollama embeddings request failed: {error}"))
                })?
                .json::<Value>()
                .await
                .map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "Decode Ollama embedding response failed: {error}"
                    ))
                })?;
            extract_ollama_embeddings(&value)
        }
    }
}

fn ollama_messages(prompt: &str, messages: &[LlmMessage]) -> Vec<Value> {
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

        if message.role == "assistant" && !message.tool_calls.is_empty() {
            let mut value = json!({
                "role": "assistant",
                "tool_calls": message
                    .tool_calls
                    .iter()
                    .enumerate()
                    .map(|(index, call)| ollama_tool_call_message(index, call))
                    .collect::<Vec<_>>(),
            });
            if !message.content.trim().is_empty() {
                value["content"] = json!(message.content);
            }
            return Some(value);
        }

        if message.role == "tool" {
            let mut value = json!({
                "role": "tool",
                "content": normalize_tool_message_content(message),
            });
            if let Some(tool_name) = &message.tool_name {
                value["tool_name"] = json!(tool_name);
            }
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

fn ollama_tool_call_message(index: usize, call: &LlmToolCall) -> Value {
    json!({
        "type": "function",
        "function": {
            "index": index,
            "name": call.name,
            "arguments": call.arguments,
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

fn process_ollama_stream_event(
    value: &Value,
    state: &mut StreamedChatState,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
) -> Result<()> {
    let message = value.get("message").unwrap_or(value);
    let content_delta = extract_text_content(&message["content"]);
    if !content_delta.is_empty() {
        let _ = tx.send(ProviderChunk::TextDelta(content_delta));
    }

    if let Some(tool_calls) = message
        .get("tool_calls")
        .or_else(|| value.get("tool_calls"))
        .and_then(Value::as_array)
    {
        for (index, item) in tool_calls.iter().enumerate() {
            let (id, name, arguments) = parse_ollama_tool_call(item, index)?;
            state.finish_tool_with_value(index, id, Some(name), arguments, tx);
        }
    }
    Ok(())
}

fn extract_text_content(value: &Value) -> String {
    match value {
        Value::String(text) => text.to_string(),
        Value::Array(items) => items
            .iter()
            .filter_map(|item| item["text"].as_str().or_else(|| item["content"].as_str()))
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn drain_next_ndjson_line(buffer: &mut String) -> Option<String> {
    let line_end = buffer.find('\n')?;
    let line = buffer[..line_end].trim().trim_end_matches('\r').to_string();
    buffer.drain(..=line_end);
    Some(line)
}

#[derive(Debug, Default)]
struct StreamedChatState {
    tool_drafts: BTreeMap<usize, ToolCallDraft>,
    finished_tools: BTreeMap<usize, LlmToolCall>,
}

impl StreamedChatState {
    fn finish_all_pending(&mut self, tx: &mpsc::UnboundedSender<ProviderChunk>) -> Result<()> {
        let indexes = self.tool_drafts.keys().copied().collect::<Vec<_>>();
        for index in indexes {
            self.finish_tool(index, tx)?;
        }
        Ok(())
    }

    fn finish_tool_with_value(
        &mut self,
        index: usize,
        id: Option<String>,
        name: Option<String>,
        arguments: Value,
        tx: &mpsc::UnboundedSender<ProviderChunk>,
    ) {
        if self.finished_tools.contains_key(&index) {
            return;
        }

        let arguments_delta =
            serde_json::to_string(&arguments).unwrap_or_else(|_| "{}".to_string());
        let draft = self.tool_drafts.entry(index).or_default();
        draft.arguments.push_str(&arguments_delta);
        if let Some(id) = id {
            draft.id = Some(id);
        }
        if let Some(name) = name {
            draft.name = Some(name);
        }
        let _ = self.finish_tool(index, tx);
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
                "Ollama tool call at index {index} is missing a function name"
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

fn extract_ollama_embeddings(value: &Value) -> Result<Vec<Vec<f32>>> {
    if let Some(items) = value["embeddings"].as_array() {
        return items.iter().map(json_array_to_f32).collect();
    }
    if value["embedding"].is_array() {
        return Ok(vec![json_array_to_f32(&value["embedding"])?]);
    }
    Err(AppError::InvalidPayload(
        "Ollama embedding response missing vectors".to_string(),
    ))
}

fn parse_ollama_tool_call(value: &Value, index: usize) -> Result<(Option<String>, String, Value)> {
    let function = value.get("function").unwrap_or(value);
    let name = function["name"]
        .as_str()
        .ok_or_else(|| AppError::InvalidPayload("Ollama tool call missing name".to_string()))?
        .to_string();
    let arguments = match function.get("arguments") {
        Some(Value::String(text)) => parse_tool_arguments(Some(text.as_str()))?,
        Some(other) if !other.is_null() => other.clone(),
        _ => json!({}),
    };
    let id = value["id"]
        .as_str()
        .map(ToOwned::to_owned)
        .or_else(|| function["id"].as_str().map(ToOwned::to_owned))
        .or_else(|| Some(format!("tool-call-{index}")));
    Ok((id, name, arguments))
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

    use super::ollama_messages;
    use crate::ai::models::LlmMessage;

    #[test]
    fn prepends_system_prompt_to_ollama_messages() {
        let messages = ollama_messages(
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
