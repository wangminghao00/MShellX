use std::collections::BTreeMap;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use reqwest::StatusCode;
use serde_json::{json, Value};

use crate::errors::{AppError, Result};

use super::agent_tools::AgentToolDefinition;
use super::secrets;
use super::storage;
use super::types::{
    LlmMessage, LlmToolCall, ProviderHealthDto, ProviderHealthStatus, ProviderKind,
    ProviderProfileDto, ProviderProfileInputDto, RouteKind, RoutedChatResponse,
    RoutedChatStreamEvent,
};

#[derive(Clone)]
pub struct ProviderRouter {
    http: reqwest::Client,
}

impl ProviderRouter {
    pub fn new() -> Result<Self> {
        let http = reqwest::Client::builder()
            .build()
            .map_err(|error| AppError::Other(format!("Create AI HTTP client failed: {error}")))?;
        Ok(Self { http })
    }

    pub fn list_profiles(&self) -> Result<Vec<ProviderProfileDto>> {
        storage::list_provider_profiles()
    }

    pub fn get_profile(&self, profile_id: &str) -> Result<Option<ProviderProfileDto>> {
        storage::get_provider_profile(profile_id)
    }

    pub fn upsert_profile(&self, input: ProviderProfileInputDto) -> Result<ProviderProfileDto> {
        storage::upsert_provider_profile(input)
    }

    pub fn delete_profile(&self, profile_id: &str) -> Result<()> {
        storage::delete_provider_profile(profile_id)
    }

    pub async fn chat(
        &self,
        route_id: Option<&str>,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        mut on_event: impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let candidates = self.resolve_targets(RouteKind::Chat, route_id)?;
        if candidates.is_empty() {
            return Err(AppError::Other(
                "No enabled AI chat provider is configured".to_string(),
            ));
        }

        let mut last_error = None;
        for (profile, model_override) in candidates {
            let mut emitted_stream_event = false;
            let mut attempt_on_event = |event: RoutedChatStreamEvent| {
                if !matches!(event, RoutedChatStreamEvent::Completed) {
                    emitted_stream_event = true;
                }
                on_event(event);
            };
            match self
                .chat_once(
                    &profile,
                    model_override.as_deref(),
                    messages,
                    tools,
                    should_cancel,
                    &mut attempt_on_event,
                )
                .await
            {
                Ok(response) => {
                    self.record_success(&profile)?;
                    return Ok(response);
                }
                Err(error) => {
                    last_error = Some(error.to_string());
                    let _ = self.record_failure(&profile, &error.to_string());
                    if emitted_stream_event {
                        return Err(error);
                    }
                }
            }
        }

        Err(AppError::Other(format!(
            "All AI chat providers failed: {}",
            last_error.unwrap_or_else(|| "unknown error".to_string())
        )))
    }

    pub async fn chat_with_profile(
        &self,
        profile_id: &str,
        model_override: Option<&str>,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        mut on_event: impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let profile = self
            .get_profile(profile_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI provider profile: {profile_id}")))?;
        if !profile.enabled {
            return Err(AppError::Other(format!(
                "AI provider `{}` is disabled",
                profile.name
            )));
        }

        match self
            .chat_once(
                &profile,
                model_override,
                messages,
                tools,
                should_cancel,
                &mut on_event,
            )
            .await
        {
            Ok(response) => {
                self.record_success(&profile)?;
                Ok(response)
            }
            Err(error) => {
                let _ = self.record_failure(&profile, &error.to_string());
                Err(error)
            }
        }
    }

    pub async fn embed(&self, route_id: Option<&str>, inputs: &[String]) -> Result<Vec<Vec<f32>>> {
        let normalized_inputs = inputs
            .iter()
            .map(|item| item.trim())
            .filter(|item| !item.is_empty())
            .map(ToOwned::to_owned)
            .collect::<Vec<_>>();
        if normalized_inputs.is_empty() {
            return Ok(Vec::new());
        }

        let candidates = self.resolve_targets(RouteKind::Embedding, route_id)?;
        if candidates.is_empty() {
            return Err(AppError::Other(
                "No enabled AI embedding provider is configured".to_string(),
            ));
        }

        let mut last_error = None;
        for (profile, model_override) in candidates {
            match self
                .embed_once(&profile, model_override.as_deref(), &normalized_inputs)
                .await
            {
                Ok(vectors) => {
                    self.record_success(&profile)?;
                    return Ok(vectors);
                }
                Err(error) => {
                    last_error = Some(error.to_string());
                    let _ = self.record_failure(&profile, &error.to_string());
                }
            }
        }

        Err(AppError::Other(format!(
            "All AI embedding providers failed: {}",
            last_error.unwrap_or_else(|| "unknown error".to_string())
        )))
    }

    pub fn mark_profile_success(&self, profile_id: &str) -> Result<()> {
        let profile = self
            .get_profile(profile_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI provider profile: {profile_id}")))?;
        self.record_success(&profile)
    }

    pub fn mark_profile_failure(&self, profile_id: &str, message: &str) -> Result<()> {
        let profile = self
            .get_profile(profile_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI provider profile: {profile_id}")))?;
        self.record_failure(&profile, message).map(|_| ())
    }

    fn resolve_targets(
        &self,
        route_kind: RouteKind,
        route_id: Option<&str>,
    ) -> Result<Vec<(ProviderProfileDto, Option<String>)>> {
        let route = match route_id {
            Some(route_id) => storage::get_model_route(route_id)?,
            None => storage::list_model_routes()?
                .into_iter()
                .find(|route| route.kind == route_kind),
        };

        if let Some(route) = route {
            let now = crate::utils::unix_timestamp_ms() as i64;
            let mut results = Vec::new();
            for entry in route.entries {
                let Some(profile) = storage::get_provider_profile(&entry.profile_id)? else {
                    continue;
                };
                if !profile.enabled || self.is_circuit_open(&profile.id, now)? {
                    continue;
                }
                results.push((profile, entry.model_override));
            }
            return Ok(results);
        }

        storage::list_provider_profiles().map(|profiles| {
            profiles
                .into_iter()
                .filter(|profile| profile.enabled)
                .map(|profile| (profile, None))
                .collect()
        })
    }

    fn is_circuit_open(&self, profile_id: &str, now: i64) -> Result<bool> {
        let health = storage::get_provider_health(profile_id)?;
        Ok(health
            .and_then(|entry| entry.circuit_open_until)
            .is_some_and(|until| until > now))
    }

    async fn chat_once(
        &self,
        profile: &ProviderProfileDto,
        model_override: Option<&str>,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let model = model_override
            .filter(|value| !value.trim().is_empty())
            .unwrap_or(&profile.default_model);
        if model.trim().is_empty() {
            return Err(AppError::Other(format!(
                "Provider `{}` is missing a default chat model",
                profile.name
            )));
        }
        match profile.kind {
            ProviderKind::Codex => self.call_codex_chat(profile, model, messages, tools).await,
            ProviderKind::OpenAi => {
                self.stream_openai_chat(profile, model, messages, tools, should_cancel, on_event)
                    .await
            }
            ProviderKind::Claude => {
                self.stream_claude_chat(profile, model, messages, tools, should_cancel, on_event)
                    .await
            }
            ProviderKind::Ollama => {
                self.stream_ollama_chat(profile, model, messages, tools, should_cancel, on_event)
                    .await
            }
        }
    }

    async fn embed_once(
        &self,
        profile: &ProviderProfileDto,
        model_override: Option<&str>,
        inputs: &[String],
    ) -> Result<Vec<Vec<f32>>> {
        let model = model_override
            .filter(|value| !value.trim().is_empty())
            .unwrap_or(&profile.default_embedding_model);
        if model.trim().is_empty() {
            return Err(AppError::Other(format!(
                "Provider `{}` is missing a default embedding model",
                profile.name
            )));
        }
        match profile.kind {
            ProviderKind::Codex => self.call_codex_embeddings(profile, model, inputs).await,
            ProviderKind::OpenAi => self.call_openai_embeddings(profile, model, inputs).await,
            ProviderKind::Claude => Err(AppError::Other(
                "Claude embedding routes are not supported by this build".to_string(),
            )),
            ProviderKind::Ollama => self.call_ollama_embeddings(profile, model, inputs).await,
        }
    }

    async fn call_openai_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/chat/completions", openai_base_url(profile));
        let payload = openai_chat_payload(model, messages, tools, false);
        let value = self
            .send_json_request(
                profile,
                &url,
                self.bearer_headers(profile)?,
                payload,
            )
            .await?;
        let mut response = extract_openai_chat_response(&value)?;
        response.provider_id = profile.id.clone();
        Ok(response)
    }

    async fn call_codex_chat(
        &self,
        profile: &ProviderProfileDto,
        _model: &str,
        _messages: &[LlmMessage],
        _tools: &[AgentToolDefinition],
    ) -> Result<RoutedChatResponse> {
        Err(AppError::Other(format!(
            "Codex provider `{}` must be executed through the local Codex CLI runtime",
            profile.name
        )))
    }

    async fn call_claude_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/messages", anthropic_base_url(profile));
        let payload = claude_chat_payload(model, messages, tools, false);
        let mut headers = HeaderMap::new();
        headers.insert("x-api-key", secret_header_value(profile)?);
        headers.insert("anthropic-version", HeaderValue::from_static("2023-06-01"));
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let value = self
            .send_json_request(profile, &url, headers, payload)
            .await?;
        let mut response = extract_claude_chat_response(&value)?;
        response.provider_id = profile.id.clone();
        Ok(response)
    }

    async fn call_ollama_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/chat", ollama_base_url(profile));
        let payload = ollama_chat_payload(model, messages, tools, false);
        let value = self
            .send_json_request(profile, &url, HeaderMap::new(), payload)
            .await?;
        let mut response = extract_ollama_chat_response(&value)?;
        response.provider_id = profile.id.clone();
        Ok(response)
    }

    async fn stream_openai_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/chat/completions", openai_base_url(profile));
        let payload = openai_chat_payload(model, messages, tools, true);
        let mut state = StreamedChatState::default();
        log::info!("[ai-stream] provider={} kind=openai status=start", profile.id);
        match self
            .send_stream_request(profile, &url, self.bearer_headers(profile)?, payload)
            .await
        {
            Ok(response) => match self
                .consume_openai_stream(response, &mut state, should_cancel, on_event)
                .await
            {
                Ok(()) => {
                    on_event(RoutedChatStreamEvent::Completed);
                    log::info!(
                        "[ai-stream] provider={} kind=openai status=completed deltas={} tools={}",
                        profile.id,
                        state.has_started(),
                        state.finished_tool_count()
                    );
                    state.into_response(profile.id.clone(), false)
                }
                Err(error) if !state.has_started() && !is_canceled_error(&error) => {
                    log::warn!(
                        "[ai-stream] provider={} kind=openai status=fallback reason={}",
                        profile.id,
                        error
                    );
                    let mut response = self.call_openai_chat(profile, model, messages, tools).await?;
                    response.used_fallback = true;
                    Ok(response)
                }
                Err(error) => Err(error),
            },
            Err(error) => {
                log::warn!(
                    "[ai-stream] provider={} kind=openai status=fallback reason={}",
                    profile.id,
                    error
                );
                let mut response = self.call_openai_chat(profile, model, messages, tools).await?;
                response.used_fallback = true;
                Ok(response)
            }
        }
    }

    async fn stream_claude_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/messages", anthropic_base_url(profile));
        let payload = claude_chat_payload(model, messages, tools, true);
        let mut headers = HeaderMap::new();
        headers.insert("x-api-key", secret_header_value(profile)?);
        headers.insert("anthropic-version", HeaderValue::from_static("2023-06-01"));
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let mut state = StreamedChatState::default();
        log::info!("[ai-stream] provider={} kind=claude status=start", profile.id);
        match self.send_stream_request(profile, &url, headers, payload).await {
            Ok(response) => match self
                .consume_claude_stream(response, &mut state, should_cancel, on_event)
                .await
            {
                Ok(()) => {
                    on_event(RoutedChatStreamEvent::Completed);
                    log::info!(
                        "[ai-stream] provider={} kind=claude status=completed deltas={} tools={}",
                        profile.id,
                        state.has_started(),
                        state.finished_tool_count()
                    );
                    state.into_response(profile.id.clone(), false)
                }
                Err(error) if !state.has_started() && !is_canceled_error(&error) => {
                    log::warn!(
                        "[ai-stream] provider={} kind=claude status=fallback reason={}",
                        profile.id,
                        error
                    );
                    let mut response = self.call_claude_chat(profile, model, messages, tools).await?;
                    response.used_fallback = true;
                    Ok(response)
                }
                Err(error) => Err(error),
            },
            Err(error) => {
                log::warn!(
                    "[ai-stream] provider={} kind=claude status=fallback reason={}",
                    profile.id,
                    error
                );
                let mut response = self.call_claude_chat(profile, model, messages, tools).await?;
                response.used_fallback = true;
                Ok(response)
            }
        }
    }

    async fn stream_ollama_chat(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        messages: &[LlmMessage],
        tools: &[AgentToolDefinition],
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<RoutedChatResponse> {
        let url = format!("{}/chat", ollama_base_url(profile));
        let payload = ollama_chat_payload(model, messages, tools, true);
        let mut state = StreamedChatState::default();
        log::info!("[ai-stream] provider={} kind=ollama status=start", profile.id);
        match self
            .send_stream_request(profile, &url, HeaderMap::new(), payload)
            .await
        {
            Ok(response) => match self
                .consume_ollama_stream(response, &mut state, should_cancel, on_event)
                .await
            {
                Ok(()) => {
                    on_event(RoutedChatStreamEvent::Completed);
                    log::info!(
                        "[ai-stream] provider={} kind=ollama status=completed deltas={} tools={}",
                        profile.id,
                        state.has_started(),
                        state.finished_tool_count()
                    );
                    state.into_response(profile.id.clone(), false)
                }
                Err(error) if !state.has_started() && !is_canceled_error(&error) => {
                    log::warn!(
                        "[ai-stream] provider={} kind=ollama status=fallback reason={}",
                        profile.id,
                        error
                    );
                    let mut response = self.call_ollama_chat(profile, model, messages, tools).await?;
                    response.used_fallback = true;
                    Ok(response)
                }
                Err(error) => Err(error),
            },
            Err(error) => {
                log::warn!(
                    "[ai-stream] provider={} kind=ollama status=fallback reason={}",
                    profile.id,
                    error
                );
                let mut response = self.call_ollama_chat(profile, model, messages, tools).await?;
                response.used_fallback = true;
                Ok(response)
            }
        }
    }

    async fn call_openai_embeddings(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        inputs: &[String],
    ) -> Result<Vec<Vec<f32>>> {
        let url = format!("{}/embeddings", openai_base_url(profile));
        let payload = json!({
            "model": model,
            "input": inputs,
        });
        let value = self
            .send_json_request(
                profile,
                &url,
                self.bearer_headers(profile)?,
                payload,
            )
            .await?;
        extract_openai_embeddings(&value)
    }

    async fn call_codex_embeddings(
        &self,
        profile: &ProviderProfileDto,
        _model: &str,
        _inputs: &[String],
    ) -> Result<Vec<Vec<f32>>> {
        Err(AppError::Other(format!(
            "Codex provider `{}` does not provide HTTP embeddings; configure a separate embedding provider",
            profile.name
        )))
    }

    async fn call_ollama_embeddings(
        &self,
        profile: &ProviderProfileDto,
        model: &str,
        inputs: &[String],
    ) -> Result<Vec<Vec<f32>>> {
        let payload = json!({
            "model": model,
            "input": inputs,
        });
        let first_url = format!("{}/embed", ollama_base_url(profile));
        match self
            .send_json_request(profile, &first_url, HeaderMap::new(), payload.clone())
            .await
        {
            Ok(value) => extract_ollama_embeddings(&value),
            Err(_) => {
                let fallback_url = format!("{}/embeddings", ollama_base_url(profile));
                let value = self
                    .send_json_request(profile, &fallback_url, HeaderMap::new(), payload)
                    .await?;
                extract_ollama_embeddings(&value)
            }
        }
    }

    async fn send_json_request(
        &self,
        profile: &ProviderProfileDto,
        url: &str,
        headers: HeaderMap,
        payload: Value,
    ) -> Result<Value> {
        let mut attempts = 0_u32;
        let max_attempts = profile.max_retries.max(1);
        loop {
            attempts += 1;
            let request = self
                .http
                .post(url)
                .headers(headers.clone())
                .json(&payload);
            let result = tokio::time::timeout(
                Duration::from_millis(profile.timeout_ms.max(1_000)),
                request.send(),
            )
            .await;

            match result {
                Ok(Ok(response)) => {
                    let status = response.status();
                    let body = response.text().await.map_err(|error| {
                        AppError::Other(format!("Read AI provider response body failed: {error}"))
                    })?;
                    if !status.is_success() {
                        if attempts < max_attempts && should_retry_http_status(status) {
                            continue;
                        }
                        return Err(AppError::Other(format!(
                            "AI provider returned {}: {}",
                            status.as_u16(),
                            truncate_response(&body)
                        )));
                    }
                    return serde_json::from_str::<Value>(&body).map_err(|error| {
                        AppError::InvalidPayload(format!(
                            "Decode AI provider response json failed: {error}"
                        ))
                    });
                }
                Ok(Err(error)) => {
                    if attempts < max_attempts {
                        continue;
                    }
                    return Err(AppError::Other(format!(
                        "AI provider HTTP request failed: {error}"
                    )));
                }
                Err(_) => {
                    if attempts < max_attempts {
                        continue;
                    }
                    return Err(AppError::Other(format!(
                        "AI provider request timed out after {} ms",
                        profile.timeout_ms
                    )));
                }
            }
        }
    }

    async fn send_stream_request(
        &self,
        profile: &ProviderProfileDto,
        url: &str,
        headers: HeaderMap,
        payload: Value,
    ) -> Result<reqwest::Response> {
        let mut attempts = 0_u32;
        let max_attempts = profile.max_retries.max(1);
        loop {
            attempts += 1;
            let request = self
                .http
                .post(url)
                .headers(headers.clone())
                .json(&payload);
            let result = tokio::time::timeout(
                Duration::from_millis(profile.timeout_ms.max(1_000)),
                request.send(),
            )
            .await;

            match result {
                Ok(Ok(response)) => {
                    let status = response.status();
                    if status.is_success() {
                        return Ok(response);
                    }

                    let body = response.text().await.map_err(|error| {
                        AppError::Other(format!("Read AI provider response body failed: {error}"))
                    })?;
                    if attempts < max_attempts && should_retry_http_status(status) {
                        continue;
                    }
                    return Err(AppError::Other(format!(
                        "AI provider returned {}: {}",
                        status.as_u16(),
                        truncate_response(&body)
                    )));
                }
                Ok(Err(error)) => {
                    if attempts < max_attempts {
                        continue;
                    }
                    return Err(AppError::Other(format!(
                        "AI provider HTTP request failed: {error}"
                    )));
                }
                Err(_) => {
                    if attempts < max_attempts {
                        continue;
                    }
                    return Err(AppError::Other(format!(
                        "AI provider request timed out after {} ms",
                        profile.timeout_ms
                    )));
                }
            }
        }
    }

    async fn consume_openai_stream(
        &self,
        mut response: reqwest::Response,
        state: &mut StreamedChatState,
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<()> {
        let mut buffer = String::new();
        let mut saw_done = false;

        if should_cancel() {
            return Err(AppError::Other("AI run canceled".to_string()));
        }
        while let Some(chunk) = response.chunk().await.map_err(|error| {
            AppError::Other(format!("Read OpenAI streaming response failed: {error}"))
        })? {
            if should_cancel() {
                return Err(AppError::Other("AI run canceled".to_string()));
            }
            if chunk.is_empty() {
                continue;
            }

            buffer.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(event) = drain_next_sse_event(&mut buffer) {
                if event.data.trim().is_empty() {
                    continue;
                }
                if event.data.trim() == "[DONE]" {
                    state.finish_all_pending(on_event)?;
                    saw_done = true;
                    break;
                }

                let value = serde_json::from_str::<Value>(&event.data).map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "Decode OpenAI streaming event failed: {error}"
                    ))
                })?;
                process_openai_stream_event(&value, state, on_event)?;
            }

            if saw_done {
                break;
            }
        }

        if saw_done {
            Ok(())
        } else {
            Err(AppError::Other(
                "OpenAI stream ended before completion".to_string(),
            ))
        }
    }

    async fn consume_claude_stream(
        &self,
        mut response: reqwest::Response,
        state: &mut StreamedChatState,
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<()> {
        let mut buffer = String::new();
        let mut saw_stop = false;

        if should_cancel() {
            return Err(AppError::Other("AI run canceled".to_string()));
        }
        while let Some(chunk) = response.chunk().await.map_err(|error| {
            AppError::Other(format!("Read Claude streaming response failed: {error}"))
        })? {
            if should_cancel() {
                return Err(AppError::Other("AI run canceled".to_string()));
            }
            if chunk.is_empty() {
                continue;
            }

            buffer.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(event) = drain_next_sse_event(&mut buffer) {
                let event_name = event
                    .event
                    .as_deref()
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                if event.data.trim().is_empty() {
                    if event_name == "message_stop" {
                        state.finish_all_pending(on_event)?;
                        saw_stop = true;
                        break;
                    }
                    continue;
                }

                let value = serde_json::from_str::<Value>(&event.data).map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "Decode Claude streaming event failed: {error}"
                    ))
                })?;
                if process_claude_stream_event(&event_name, &value, state, on_event)? {
                    saw_stop = true;
                    break;
                }
            }

            if saw_stop {
                break;
            }
        }

        if saw_stop {
            Ok(())
        } else {
            Err(AppError::Other(
                "Claude stream ended before completion".to_string(),
            ))
        }
    }

    async fn consume_ollama_stream(
        &self,
        mut response: reqwest::Response,
        state: &mut StreamedChatState,
        should_cancel: &impl Fn() -> bool,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<()> {
        let mut buffer = String::new();
        let mut saw_done = false;

        if should_cancel() {
            return Err(AppError::Other("AI run canceled".to_string()));
        }
        while let Some(chunk) = response.chunk().await.map_err(|error| {
            AppError::Other(format!("Read Ollama streaming response failed: {error}"))
        })? {
            if should_cancel() {
                return Err(AppError::Other("AI run canceled".to_string()));
            }
            if chunk.is_empty() {
                continue;
            }

            buffer.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(line) = drain_next_ndjson_line(&mut buffer) {
                if line.trim().is_empty() {
                    continue;
                }
                let value = serde_json::from_str::<Value>(&line).map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "Decode Ollama streaming event failed: {error}"
                    ))
                })?;
                if process_ollama_stream_event(&value, state, on_event)? {
                    saw_done = true;
                    break;
                }
            }

            if saw_done {
                break;
            }
        }

        if !saw_done {
            let tail = buffer.trim();
            if !tail.is_empty() {
                let value = serde_json::from_str::<Value>(tail).map_err(|error| {
                    AppError::InvalidPayload(format!(
                        "Decode trailing Ollama streaming event failed: {error}"
                    ))
                })?;
                saw_done = process_ollama_stream_event(&value, state, on_event)?;
            }
        }

        if saw_done {
            Ok(())
        } else {
            Err(AppError::Other(
                "Ollama stream ended before completion".to_string(),
            ))
        }
    }

    fn bearer_headers(&self, profile: &ProviderProfileDto) -> Result<HeaderMap> {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, bearer_header_value(profile)?);
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        Ok(headers)
    }

    fn record_success(&self, profile: &ProviderProfileDto) -> Result<()> {
        let entry = ProviderHealthDto {
            profile_id: profile.id.clone(),
            status: ProviderHealthStatus::Healthy,
            last_error: String::new(),
            consecutive_failures: 0,
            circuit_open_until: None,
            updated_at: crate::utils::unix_timestamp_ms() as i64,
        };
        self.store_health(entry)
    }

    fn record_failure(&self, profile: &ProviderProfileDto, message: &str) -> Result<ProviderHealthDto> {
        let previous = storage::get_provider_health(&profile.id)?;
        let failures = previous
            .map(|entry| entry.consecutive_failures)
            .unwrap_or(0)
            .saturating_add(1);
        let now = crate::utils::unix_timestamp_ms() as i64;
        let circuit_open_until = if failures >= 3 { Some(now + 30_000) } else { None };
        let status = if circuit_open_until.is_some() {
            ProviderHealthStatus::CircuitOpen
        } else if failures >= 2 {
            ProviderHealthStatus::Unhealthy
        } else {
            ProviderHealthStatus::Degraded
        };
        let entry = ProviderHealthDto {
            profile_id: profile.id.clone(),
            status,
            last_error: message.to_string(),
            consecutive_failures: failures,
            circuit_open_until,
            updated_at: now,
        };
        self.store_health(entry.clone())?;
        Ok(entry)
    }

    fn store_health(&self, entry: ProviderHealthDto) -> Result<()> {
        storage::upsert_provider_health(&entry)
    }
}

fn openai_base_url(profile: &ProviderProfileDto) -> String {
    if profile.base_url.trim().is_empty() {
        "https://api.openai.com/v1".to_string()
    } else {
        profile.base_url.trim_end_matches('/').to_string()
    }
}

fn anthropic_base_url(profile: &ProviderProfileDto) -> String {
    if profile.base_url.trim().is_empty() {
        "https://api.anthropic.com/v1".to_string()
    } else {
        profile.base_url.trim_end_matches('/').to_string()
    }
}

fn ollama_base_url(profile: &ProviderProfileDto) -> String {
    let base = if profile.base_url.trim().is_empty() {
        "http://127.0.0.1:11434".to_string()
    } else {
        profile.base_url.trim_end_matches('/').to_string()
    };
    if base.ends_with("/api") {
        base
    } else {
        format!("{base}/api")
    }
}

fn bearer_header_value(profile: &ProviderProfileDto) -> Result<HeaderValue> {
    let secret = secrets::get_secret(&profile.secret_ref)?
        .ok_or_else(|| AppError::Other(format!("Missing API key for provider `{}`", profile.name)))?;
    HeaderValue::from_str(&format!("Bearer {secret}"))
        .map_err(|error| AppError::Other(format!("Build provider auth header failed: {error}")))
}

fn secret_header_value(profile: &ProviderProfileDto) -> Result<HeaderValue> {
    let secret = secrets::get_secret(&profile.secret_ref)?
        .ok_or_else(|| AppError::Other(format!("Missing API key for provider `{}`", profile.name)))?;
    HeaderValue::from_str(&secret)
        .map_err(|error| AppError::Other(format!("Build provider secret header failed: {error}")))
}

fn normalize_claude_role(role: &str) -> &'static str {
    match role {
        "assistant" => "assistant",
        _ => "user",
    }
}

fn openai_chat_payload(
    model: &str,
    messages: &[LlmMessage],
    tools: &[AgentToolDefinition],
    stream: bool,
) -> Value {
    let mut payload = json!({
        "model": model,
        "messages": openai_messages(messages),
        "stream": stream,
    });
    if !tools.is_empty() {
        payload["tools"] = json!(openai_tools(tools));
    }
    payload
}

fn claude_chat_payload(
    model: &str,
    messages: &[LlmMessage],
    tools: &[AgentToolDefinition],
    stream: bool,
) -> Value {
    let mut system_segments = Vec::new();
    let mut claude_messages = Vec::new();

    for message in messages {
        match message.role.as_str() {
            "system" => {
                if !message.content.trim().is_empty() {
                    system_segments.push(message.content.clone());
                }
            }
            "tool" => {
                let Some(tool_use_id) = message.tool_call_id.clone() else {
                    continue;
                };
                claude_messages.push(json!({
                    "role": "user",
                    "content": [{
                        "type": "tool_result",
                        "tool_use_id": tool_use_id,
                        "content": normalize_tool_message_content(message),
                        "is_error": message.is_error,
                    }],
                }));
            }
            "assistant" => {
                let content = claude_assistant_content(message);
                if !content.is_empty() {
                    claude_messages.push(json!({
                        "role": "assistant",
                        "content": content,
                    }));
                }
            }
            _ => {
                if message.content.trim().is_empty() {
                    continue;
                }
                claude_messages.push(json!({
                    "role": normalize_claude_role(&message.role),
                    "content": [{
                        "type": "text",
                        "text": message.content,
                    }],
                }));
            }
        }
    }

    let mut payload = json!({
        "model": model,
        "messages": claude_messages,
        "max_tokens": 4096,
        "stream": stream,
    });
    if !system_segments.is_empty() {
        payload["system"] = json!(system_segments.join("\n\n"));
    }
    if !tools.is_empty() {
        payload["tools"] = json!(claude_tools(tools));
    }
    payload
}

fn ollama_chat_payload(
    model: &str,
    messages: &[LlmMessage],
    tools: &[AgentToolDefinition],
    stream: bool,
) -> Value {
    let mut payload = json!({
        "model": model,
        "messages": ollama_messages(messages),
        "stream": stream,
    });
    if !tools.is_empty() {
        payload["tools"] = json!(openai_tools(tools));
    }
    payload
}

fn openai_messages(messages: &[LlmMessage]) -> Vec<Value> {
    messages
        .iter()
        .filter_map(|message| {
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
        })
        .collect()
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

fn ollama_messages(messages: &[LlmMessage]) -> Vec<Value> {
    messages
        .iter()
        .filter_map(|message| {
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
        })
        .collect()
}

fn openai_tools(tools: &[AgentToolDefinition]) -> Vec<Value> {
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

fn claude_tools(tools: &[AgentToolDefinition]) -> Vec<Value> {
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

fn extract_openai_chat_response(value: &Value) -> Result<RoutedChatResponse> {
    let message = &value["choices"][0]["message"];
    let content = extract_text_content(&message["content"]);
    let tool_calls = extract_openai_tool_calls(&message["tool_calls"])?;
    if content.trim().is_empty() && tool_calls.is_empty() {
        return Err(AppError::InvalidPayload(
            "OpenAI chat response missing text and tool calls".to_string(),
        ));
    }
    Ok(RoutedChatResponse {
        provider_id: String::new(),
        content,
        tool_calls,
        used_fallback: false,
    })
}

fn extract_claude_chat_response(value: &Value) -> Result<RoutedChatResponse> {
    let mut content = String::new();
    let mut tool_calls = Vec::new();
    let items = value["content"].as_array().ok_or_else(|| {
        AppError::InvalidPayload("Claude chat response missing content blocks".to_string())
    })?;

    for item in items {
        match item["type"].as_str().unwrap_or_default() {
            "text" => {
                if let Some(text) = item["text"].as_str() {
                    content.push_str(text);
                }
            }
            "tool_use" => {
                let id = item["id"]
                    .as_str()
                    .unwrap_or("tool-call-0")
                    .to_string();
                let name = item["name"]
                    .as_str()
                    .ok_or_else(|| {
                        AppError::InvalidPayload(
                            "Claude tool_use block missing tool name".to_string(),
                        )
                    })?
                    .to_string();
                tool_calls.push(LlmToolCall {
                    id,
                    name,
                    arguments: item.get("input").cloned().unwrap_or_else(|| json!({})),
                });
            }
            _ => {}
        }
    }

    if content.trim().is_empty() && tool_calls.is_empty() {
        return Err(AppError::InvalidPayload(
            "Claude chat response missing text and tool calls".to_string(),
        ));
    }

    Ok(RoutedChatResponse {
        provider_id: String::new(),
        content,
        tool_calls,
        used_fallback: false,
    })
}

fn extract_ollama_chat_response(value: &Value) -> Result<RoutedChatResponse> {
    let message = value.get("message").unwrap_or(value);
    let content = extract_text_content(&message["content"]);
    let fallback_content = value["response"].as_str().unwrap_or_default();
    let tool_calls = extract_ollama_tool_calls(
        message
            .get("tool_calls")
            .or_else(|| value.get("tool_calls"))
            .unwrap_or(&Value::Null),
    )?;
    let content = if content.trim().is_empty() {
        fallback_content.to_string()
    } else {
        content
    };
    if content.trim().is_empty() && tool_calls.is_empty() {
        return Err(AppError::InvalidPayload(
            "Ollama chat response missing text and tool calls".to_string(),
        ));
    }
    Ok(RoutedChatResponse {
        provider_id: String::new(),
        content,
        tool_calls,
        used_fallback: false,
    })
}

fn process_openai_stream_event(
    value: &Value,
    state: &mut StreamedChatState,
    on_event: &mut impl FnMut(RoutedChatStreamEvent),
) -> Result<()> {
    if let Some(choices) = value["choices"].as_array() {
        for choice in choices {
            let delta = &choice["delta"];
            let content_delta = extract_text_content(&delta["content"]);
            if !content_delta.is_empty() {
                state.push_text_delta(content_delta, on_event);
            }

            if let Some(tool_calls) = delta["tool_calls"].as_array() {
                for (fallback_index, tool_call) in tool_calls.iter().enumerate() {
                    let index = tool_call["index"]
                        .as_u64()
                        .map(|value| value as usize)
                        .unwrap_or(fallback_index);
                    let id = tool_call["id"].as_str().map(ToOwned::to_owned);
                    let name = tool_call["function"]["name"].as_str().map(ToOwned::to_owned);
                    let arguments_delta = tool_call["function"]["arguments"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    state.push_tool_delta(index, id, name, arguments_delta, on_event);
                }
            }

            if choice["finish_reason"].as_str().is_some() {
                state.finish_all_pending(on_event)?;
            }
        }
    }
    Ok(())
}

fn process_claude_stream_event(
    event_name: &str,
    value: &Value,
    state: &mut StreamedChatState,
    on_event: &mut impl FnMut(RoutedChatStreamEvent),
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
                        state.push_text_delta(text, on_event);
                    }
                }
                "tool_use" => {
                    state.push_tool_delta(
                        index,
                        block["id"].as_str().map(ToOwned::to_owned),
                        block["name"].as_str().map(ToOwned::to_owned),
                        String::new(),
                        on_event,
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
                    let text = value["delta"]["text"].as_str().unwrap_or_default().to_string();
                    if !text.is_empty() {
                        state.push_text_delta(text, on_event);
                    }
                }
                "input_json_delta" => {
                    let partial_json = value["delta"]["partial_json"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string();
                    state.push_tool_delta(index, None, None, partial_json, on_event);
                }
                _ => {}
            }
            Ok(false)
        }
        "content_block_stop" => {
            let index = value["index"].as_u64().unwrap_or_default() as usize;
            state.finish_tool(index, on_event)?;
            Ok(false)
        }
        "message_delta" => {
            if value["delta"]["stop_reason"].as_str().is_some() {
                state.finish_all_pending(on_event)?;
            }
            Ok(false)
        }
        "message_stop" => {
            state.finish_all_pending(on_event)?;
            Ok(true)
        }
        _ => Ok(false),
    }
}

fn process_ollama_stream_event(
    value: &Value,
    state: &mut StreamedChatState,
    on_event: &mut impl FnMut(RoutedChatStreamEvent),
) -> Result<bool> {
    let message = value.get("message").unwrap_or(value);
    let content_delta = extract_text_content(&message["content"]);
    if !content_delta.is_empty() {
        state.push_text_delta(content_delta, on_event);
    }

    if let Some(tool_calls) = message
        .get("tool_calls")
        .or_else(|| value.get("tool_calls"))
        .and_then(Value::as_array)
    {
        for (index, item) in tool_calls.iter().enumerate() {
            let (id, name, arguments) = parse_ollama_tool_call(item, index)?;
            state.finish_tool_with_value(index, id, Some(name), arguments, on_event);
        }
    }

    let done = value["done"].as_bool().unwrap_or(false);
    if done {
        state.finish_all_pending(on_event)?;
    }
    Ok(done)
}

fn extract_openai_tool_calls(value: &Value) -> Result<Vec<LlmToolCall>> {
    let Some(items) = value.as_array() else {
        return Ok(Vec::new());
    };

    items
        .iter()
        .enumerate()
        .map(|(index, item)| {
            let name = item["function"]["name"]
                .as_str()
                .ok_or_else(|| {
                    AppError::InvalidPayload("OpenAI tool call missing function name".to_string())
                })?
                .to_string();
            Ok(LlmToolCall {
                id: item["id"]
                    .as_str()
                    .map(ToOwned::to_owned)
                    .unwrap_or_else(|| format!("tool-call-{index}")),
                name,
                arguments: parse_tool_arguments(item["function"]["arguments"].as_str())?,
            })
        })
        .collect()
}

fn extract_ollama_tool_calls(value: &Value) -> Result<Vec<LlmToolCall>> {
    let Some(items) = value.as_array() else {
        return Ok(Vec::new());
    };

    items
        .iter()
        .enumerate()
        .map(|(index, item)| {
            let (id, name, arguments) = parse_ollama_tool_call(item, index)?;
            Ok(LlmToolCall {
                id: id.unwrap_or_else(|| format!("tool-call-{index}")),
                name,
                arguments,
            })
        })
        .collect()
}

fn parse_ollama_tool_call(
    value: &Value,
    index: usize,
) -> Result<(Option<String>, String, Value)> {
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
        AppError::InvalidPayload(format!("Decode tool arguments json failed: {error}"))
    })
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

fn drain_next_ndjson_line(buffer: &mut String) -> Option<String> {
    let line_end = buffer.find('\n')?;
    let line = buffer[..line_end].trim().trim_end_matches('\r').to_string();
    buffer.drain(..=line_end);
    Some(line)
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
    content: String,
    tool_drafts: BTreeMap<usize, ToolCallDraft>,
    finished_tools: BTreeMap<usize, LlmToolCall>,
    started: bool,
}

impl StreamedChatState {
    fn has_started(&self) -> bool {
        self.started
    }

    fn finished_tool_count(&self) -> usize {
        self.finished_tools.len()
    }

    fn push_text_delta(
        &mut self,
        delta: String,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) {
        if delta.is_empty() {
            return;
        }
        self.started = true;
        self.content.push_str(&delta);
        on_event(RoutedChatStreamEvent::TextDelta(delta));
    }

    fn push_tool_delta(
        &mut self,
        index: usize,
        id: Option<String>,
        name: Option<String>,
        arguments_delta: String,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) {
        if self.finished_tools.contains_key(&index) {
            return;
        }

        let draft = self.tool_drafts.entry(index).or_default();
        if let Some(id) = id.clone() {
            draft.id = Some(id);
        }
        if let Some(name) = name.clone() {
            draft.name = Some(name);
        }
        if !arguments_delta.is_empty() {
            draft.arguments.push_str(&arguments_delta);
        }
        self.started = true;
        on_event(RoutedChatStreamEvent::ToolCallDelta {
            index,
            id,
            name,
            arguments_delta,
        });
    }

    fn finish_tool(
        &mut self,
        index: usize,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<()> {
        if self.finished_tools.contains_key(&index) {
            return Ok(());
        }

        let Some(draft) = self.tool_drafts.remove(&index) else {
            return Ok(());
        };
        let name = draft.name.ok_or_else(|| {
            AppError::InvalidPayload(format!(
                "Streamed tool call at index {index} is missing a function name"
            ))
        })?;
        let call = LlmToolCall {
            id: draft.id.unwrap_or_else(|| format!("tool-call-{index}")),
            name,
            arguments: parse_tool_arguments(Some(draft.arguments.as_str()))?,
        };
        self.started = true;
        self.finished_tools.insert(index, call.clone());
        on_event(RoutedChatStreamEvent::ToolCallFinished { index, call });
        Ok(())
    }

    fn finish_tool_with_value(
        &mut self,
        index: usize,
        id: Option<String>,
        name: Option<String>,
        arguments: Value,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) {
        if self.finished_tools.contains_key(&index) {
            return;
        }

        let arguments_delta =
            serde_json::to_string(&arguments).unwrap_or_else(|_| "{}".to_string());
        self.push_tool_delta(index, id.clone(), name.clone(), arguments_delta, on_event);

        let Some(tool_name) = name.or_else(|| {
            self.tool_drafts
                .get(&index)
                .and_then(|draft| draft.name.clone())
        }) else {
            return;
        };
        let tool_call = LlmToolCall {
            id: id
                .or_else(|| self.tool_drafts.get(&index).and_then(|draft| draft.id.clone()))
                .unwrap_or_else(|| format!("tool-call-{index}")),
            name: tool_name,
            arguments,
        };
        self.started = true;
        self.tool_drafts.remove(&index);
        self.finished_tools.insert(index, tool_call.clone());
        on_event(RoutedChatStreamEvent::ToolCallFinished {
            index,
            call: tool_call,
        });
    }

    fn finish_all_pending(
        &mut self,
        on_event: &mut impl FnMut(RoutedChatStreamEvent),
    ) -> Result<()> {
        let indexes = self.tool_drafts.keys().copied().collect::<Vec<_>>();
        for index in indexes {
            self.finish_tool(index, on_event)?;
        }
        Ok(())
    }

    fn into_response(self, provider_id: String, used_fallback: bool) -> Result<RoutedChatResponse> {
        if !self.tool_drafts.is_empty() {
            return Err(AppError::InvalidPayload(
                "Provider stream completed before tool call aggregation finished".to_string(),
            ));
        }
        if self.content.trim().is_empty() && self.finished_tools.is_empty() {
            return Err(AppError::InvalidPayload(
                "Provider stream completed without text or tool calls".to_string(),
            ));
        }

        Ok(RoutedChatResponse {
            provider_id,
            content: self.content,
            tool_calls: self
                .finished_tools
                .into_iter()
                .map(|(_, call)| call)
                .collect(),
            used_fallback,
        })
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

fn extract_openai_embeddings(value: &Value) -> Result<Vec<Vec<f32>>> {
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
        .ok_or_else(|| AppError::InvalidPayload("OpenAI embedding response missing vectors".to_string()))
}

fn extract_ollama_embeddings(value: &Value) -> Result<Vec<Vec<f32>>> {
    if let Some(items) = value["embeddings"].as_array() {
        return items
            .iter()
            .map(json_array_to_f32)
            .collect::<Result<Vec<_>>>();
    }
    if value["embedding"].is_array() {
        return Ok(vec![json_array_to_f32(&value["embedding"])?]);
    }
    Err(AppError::InvalidPayload(
        "Ollama embedding response missing vectors".to_string(),
    ))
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

fn truncate_response(value: &str) -> String {
    const MAX_CHARS: usize = 300;
    let mut chars = value.trim().chars();
    let shortened = chars.by_ref().take(MAX_CHARS).collect::<String>();
    if chars.next().is_some() {
        format!("{shortened}...")
    } else {
        shortened
    }
}

fn should_retry_http_status(status: StatusCode) -> bool {
    status == StatusCode::TOO_MANY_REQUESTS
        || status == StatusCode::REQUEST_TIMEOUT
        || status.is_server_error()
}

fn is_canceled_error(error: &AppError) -> bool {
    error.to_string() == "AI run canceled"
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use reqwest::StatusCode;

    use super::{
        drain_next_ndjson_line, drain_next_sse_event, process_claude_stream_event,
        process_ollama_stream_event, process_openai_stream_event, should_retry_http_status,
        RoutedChatStreamEvent, StreamedChatState,
    };

    #[test]
    fn retryable_statuses_match_router_ha_policy() {
        assert!(should_retry_http_status(StatusCode::TOO_MANY_REQUESTS));
        assert!(should_retry_http_status(StatusCode::REQUEST_TIMEOUT));
        assert!(should_retry_http_status(StatusCode::BAD_GATEWAY));
        assert!(!should_retry_http_status(StatusCode::BAD_REQUEST));
        assert!(!should_retry_http_status(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn openai_stream_aggregates_text_and_tool_arguments() {
        let mut state = StreamedChatState::default();
        let mut events = Vec::new();

        process_openai_stream_event(
            &json!({
                "choices": [{
                    "delta": {
                        "content": "Hello",
                        "tool_calls": [{
                            "index": 0,
                            "id": "call_1",
                            "type": "function",
                            "function": {
                                "name": "knowledge.search",
                                "arguments": ""
                            }
                        }]
                    },
                    "finish_reason": null
                }]
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("openai event should parse");

        process_openai_stream_event(
            &json!({
                "choices": [{
                    "delta": {
                        "tool_calls": [{
                            "index": 0,
                            "function": {
                                "arguments": "{\"query\":\"mshellx\"}"
                            }
                        }]
                    },
                    "finish_reason": "tool_calls"
                }]
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("openai tool delta should parse");

        let response = state
            .into_response("openai".to_string(), false)
            .expect("response should assemble");
        assert_eq!(response.content, "Hello");
        assert_eq!(response.tool_calls.len(), 1);
        assert_eq!(response.tool_calls[0].name, "knowledge.search");
        assert_eq!(response.tool_calls[0].arguments["query"], json!("mshellx"));
        assert!(
            events
                .iter()
                .any(|event| matches!(event, RoutedChatStreamEvent::ToolCallFinished { .. }))
        );
    }

    #[test]
    fn claude_stream_aggregates_input_json_delta() {
        let mut state = StreamedChatState::default();
        let mut events = Vec::new();

        process_claude_stream_event(
            "content_block_start",
            &json!({
                "index": 0,
                "content_block": {
                    "type": "tool_use",
                    "id": "toolu_1",
                    "name": "remote.fs.read"
                }
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("tool start should parse");

        process_claude_stream_event(
            "content_block_delta",
            &json!({
                "index": 0,
                "delta": {
                    "type": "input_json_delta",
                    "partial_json": "{\"path\":\"/etc/hosts\"}"
                }
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("tool delta should parse");

        process_claude_stream_event(
            "content_block_stop",
            &json!({
                "index": 0
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("tool stop should parse");

        let response = state
            .into_response("claude".to_string(), false)
            .expect("response should assemble");
        assert_eq!(response.tool_calls.len(), 1);
        assert_eq!(response.tool_calls[0].name, "remote.fs.read");
        assert_eq!(response.tool_calls[0].arguments["path"], json!("/etc/hosts"));
        assert!(
            events
                .iter()
                .any(|event| matches!(event, RoutedChatStreamEvent::ToolCallDelta { .. }))
        );
    }

    #[test]
    fn ollama_stream_parses_ndjson_text_and_tools() {
        let mut state = StreamedChatState::default();
        let mut events = Vec::new();

        let done = process_ollama_stream_event(
            &json!({
                "message": {
                    "role": "assistant",
                    "content": "Hi",
                    "tool_calls": [{
                        "function": {
                            "name": "scripts.list",
                            "arguments": {}
                        }
                    }]
                },
                "done": true
            }),
            &mut state,
            &mut |event| events.push(event),
        )
        .expect("ollama event should parse");

        assert!(done);
        let response = state
            .into_response("ollama".to_string(), false)
            .expect("response should assemble");
        assert_eq!(response.content, "Hi");
        assert_eq!(response.tool_calls[0].name, "scripts.list");
        assert_eq!(response.tool_calls[0].arguments, json!({}));
        assert!(
            events
                .iter()
                .any(|event| matches!(event, RoutedChatStreamEvent::TextDelta(_)))
        );
    }

    #[test]
    fn sse_parser_drains_multiline_frames() {
        let mut buffer =
            "event: content_block_delta\r\ndata: {\"type\":\"content_block_delta\"}\r\n\r\n"
                .to_string();
        let frame = drain_next_sse_event(&mut buffer).expect("frame should exist");
        assert_eq!(frame.event.as_deref(), Some("content_block_delta"));
        assert_eq!(frame.data, "{\"type\":\"content_block_delta\"}");
        assert!(buffer.is_empty());
    }

    #[test]
    fn ndjson_parser_drains_lines() {
        let mut buffer = "{\"a\":1}\n{\"b\":2}".to_string();
        assert_eq!(drain_next_ndjson_line(&mut buffer).as_deref(), Some("{\"a\":1}"));
        assert_eq!(buffer, "{\"b\":2}");
    }
}
