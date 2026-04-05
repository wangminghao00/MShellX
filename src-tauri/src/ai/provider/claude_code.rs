use std::collections::BTreeMap;

use async_trait::async_trait;
use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderValue, CONTENT_TYPE};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio_stream::wrappers::UnboundedReceiverStream;

use crate::ai::models::{
    LlmMessage, LlmToolCall, ProviderChatRequest, ProviderChunk, ProviderProfileDto,
    ProviderStream, ToolSchema,
};
use crate::errors::{AppError, Result};

use super::{normalize_base_url, provider_secret, AiProvider};

#[derive(Clone, Default)]
pub struct ClaudeCodeProvider {
    client: reqwest::Client,
}

impl ClaudeCodeProvider {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }
}

#[async_trait]
impl AiProvider for ClaudeCodeProvider {
    async fn stream_chat(
        &self,
        profile: &ProviderProfileDto,
        request: ProviderChatRequest,
    ) -> Result<ProviderStream> {
        let base_url = normalize_base_url(&profile.base_url, "https://api.anthropic.com");
        let api_key = provider_secret(profile)?.ok_or_else(|| {
            AppError::Other(format!(
                "ClaudeCode provider `{}` is missing an API key",
                profile.name
            ))
        })?;
        stream_chat_with_client(self.client.clone(), base_url, api_key, request).await
    }
}

async fn stream_chat_with_client(
    client: reqwest::Client,
    base_url: String,
    api_key: String,
    request: ProviderChatRequest,
) -> Result<ProviderStream> {
    let url = format!("{}/v1/messages", base_url.trim_end_matches('/'));
    let mut headers = HeaderMap::new();
    headers.insert("x-api-key", header_value(&api_key)?);
    headers.insert("anthropic-version", HeaderValue::from_static("2023-06-01"));
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    let payload = claude_chat_payload(&request);
    let response = client
        .post(url)
        .headers(headers)
        .json(&payload)
        .send()
        .await
        .map_err(|error| AppError::Other(format!("ClaudeCode chat request failed: {error}")))?;
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(AppError::Other(format!(
            "ClaudeCode chat returned {}: {}",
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
                        "Read ClaudeCode stream failed: {error}"
                    )));
                    return;
                }
            };
            buffer.push_str(&String::from_utf8_lossy(&bytes));
            while let Some(frame) = drain_next_sse_event(&mut buffer) {
                if frame.data.trim().is_empty() {
                    continue;
                }
                let value = match serde_json::from_str::<Value>(&frame.data) {
                    Ok(value) => value,
                    Err(error) => {
                        let _ = tx.send(ProviderChunk::Error(format!(
                            "Decode ClaudeCode SSE payload failed: {error}"
                        )));
                        return;
                    }
                };
                match process_claude_stream_event(
                    frame.event.as_deref().unwrap_or_default(),
                    &value,
                    &mut state,
                    &tx,
                ) {
                    Ok(done) => {
                        if done {
                            let _ = tx.send(ProviderChunk::Completed);
                            return;
                        }
                    }
                    Err(error) => {
                        let _ = tx.send(ProviderChunk::Error(error.to_string()));
                        return;
                    }
                }
            }
        }

        match state.finish_all_pending(&tx) {
            Ok(()) => {
                let _ = tx.send(ProviderChunk::Completed);
            }
            Err(error) => {
                let _ = tx.send(ProviderChunk::Error(error.to_string()));
            }
        }
    });

    Ok(Box::pin(UnboundedReceiverStream::new(rx)))
}

fn claude_chat_payload(request: &ProviderChatRequest) -> Value {
    let mut system_segments = Vec::new();
    let mut claude_messages = Vec::new();

    if !request.prompt.trim().is_empty() {
        system_segments.push(request.prompt.clone());
    }

    for message in &request.messages {
        if message.role == "system" {
            if !message.content.trim().is_empty() {
                system_segments.push(message.content.clone());
            }
            continue;
        }

        if message.role == "assistant" && !message.tool_calls.is_empty() {
            claude_messages.push(json!({
                "role": "assistant",
                "content": claude_assistant_content(message),
            }));
            continue;
        }

        if message.role == "tool" {
            claude_messages.push(json!({
                "role": "user",
                "content": [{
                    "type": "tool_result",
                    "tool_use_id": message.tool_call_id.clone().unwrap_or_default(),
                    "content": message.content,
                    "is_error": message.is_error,
                }],
            }));
            continue;
        }

        if !message.content.trim().is_empty() {
            claude_messages.push(json!({
                "role": message.role,
                "content": [{
                    "type": "text",
                    "text": message.content,
                }],
            }));
        }
    }

    let mut payload = json!({
        "model": request.model,
        "messages": claude_messages,
        "max_tokens": 4096,
        "stream": true,
    });
    if !system_segments.is_empty() {
        payload["system"] = json!(system_segments.join("\n\n"));
    }
    if !request.tool_schema.is_empty() {
        payload["tools"] = json!(claude_tools(&request.tool_schema));
    }
    payload
}

fn claude_assistant_content(message: &LlmMessage) -> Vec<Value> {
    let mut items = Vec::new();
    if !message.content.trim().is_empty() {
        items.push(json!({
            "type": "text",
            "text": message.content,
        }));
    }
    items.extend(message.tool_calls.iter().map(|call| {
        json!({
            "type": "tool_use",
            "id": call.id,
            "name": call.name,
            "input": call.arguments,
        })
    }));
    items
}

fn claude_tools(tools: &[ToolSchema]) -> Vec<Value> {
    tools
        .iter()
        .map(|tool| {
            json!({
                "name": tool.name,
                "description": tool.description,
                "input_schema": tool.input_schema,
            })
        })
        .collect()
}

fn process_claude_stream_event(
    event_name: &str,
    value: &Value,
    state: &mut StreamedChatState,
    tx: &mpsc::UnboundedSender<ProviderChunk>,
) -> Result<bool> {
    let event_type = if event_name.trim().is_empty() {
        value["type"].as_str().unwrap_or_default()
    } else {
        event_name
    };

    match event_type {
        "content_block_start" => {
            let index = value["index"].as_u64().unwrap_or_default() as usize;
            let block = &value["content_block"];
            match block["type"].as_str().unwrap_or_default() {
                "text" => {
                    let text = block["text"].as_str().unwrap_or_default().to_string();
                    if !text.is_empty() {
                        let _ = tx.send(ProviderChunk::TextDelta(text));
                    }
                }
                "tool_use" => {
                    state.push_tool_delta(
                        index,
                        block["id"].as_str().map(ToOwned::to_owned),
                        block["name"].as_str().map(ToOwned::to_owned),
                        String::new(),
                    );
                }
                _ => {}
            }
            Ok(false)
        }
        "content_block_delta" => {
            let index = value["index"].as_u64().unwrap_or_default() as usize;
            match value["delta"]["type"].as_str().unwrap_or_default() {
                "text_delta" => {
                    let text = value["delta"]["text"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    if !text.is_empty() {
                        let _ = tx.send(ProviderChunk::TextDelta(text));
                    }
                }
                "input_json_delta" => {
                    let partial_json = value["delta"]["partial_json"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    state.push_tool_delta(index, None, None, partial_json);
                }
                _ => {}
            }
            Ok(false)
        }
        "content_block_stop" => {
            let index = value["index"].as_u64().unwrap_or_default() as usize;
            state.finish_tool(index, tx)?;
            Ok(false)
        }
        "message_delta" => {
            if value["delta"]["stop_reason"].as_str().is_some() {
                state.finish_all_pending(tx)?;
            }
            Ok(false)
        }
        "message_stop" => {
            state.finish_all_pending(tx)?;
            Ok(true)
        }
        _ => Ok(false),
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
        event,
        data: data_lines.join("\n"),
    }
}

#[derive(Debug, Default)]
struct StreamedChatState {
    tool_drafts: BTreeMap<usize, ToolCallDraft>,
    finished_tools: BTreeMap<usize, LlmToolCall>,
}

impl StreamedChatState {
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
                "ClaudeCode tool call at index {index} is missing a function name"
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

    fn finish_all_pending(&mut self, tx: &mpsc::UnboundedSender<ProviderChunk>) -> Result<()> {
        let indexes = self.tool_drafts.keys().copied().collect::<Vec<_>>();
        for index in indexes {
            self.finish_tool(index, tx)?;
        }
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
    event: Option<String>,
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

fn header_value(value: &str) -> Result<HeaderValue> {
    HeaderValue::from_str(value)
        .map_err(|error| AppError::Other(format!("Build HTTP header failed: {error}")))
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
