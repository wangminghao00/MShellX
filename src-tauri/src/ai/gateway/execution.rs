use super::execution_support::{
    bind_assistant_to_terminal_output, build_page_action_request, extract_latest_terminal_output,
    maybe_emit_live_assistant_text,
};
use super::helpers::{emit_step_update, provider_kind_label, stringify_tool_output};
use super::*;

pub(super) enum ProviderAttempt {
    Completed,
    Canceled,
    RetryCurrentProvider,
    RetryNextProvider(String),
}

impl AiGateway {
    pub(super) async fn run_provider_attempt(
        &self,
        req: &ChatRequest,
        tx: &mpsc::UnboundedSender<ChatChunk>,
        profile: &crate::ai::models::ProviderProfileDto,
        mut stream: ProviderStream,
        seq: &mut u64,
        plan: &mut OrchestrationPlan,
        messages: &mut Vec<LlmMessage>,
        tool_turns: &mut usize,
        mutating_confirmation_used: &mut bool,
    ) -> Result<ProviderAttempt> {
        let mut assistant_text = String::new();
        let mut tool_calls = Vec::new();
        let mut emitted = false;
        let mut emitted_substantive = false;
        let mut last_provider_detail: Option<String> = None;
        let live_text_mode = profile.kind == ProviderKind::Codex;
        let mut forwarded_text_bytes = 0_usize;

        while let Some(event) = stream.next().await {
            if self.runs.is_canceled(&req.run_id) {
                log::info!(
                    "[ai-gateway] canceled during provider stream run_id={} provider_id={}",
                    req.run_id,
                    profile.id
                );
                return Ok(ProviderAttempt::Canceled);
            }

            match event {
                crate::ai::models::ProviderChunk::ProviderSession {
                    session_id,
                    resumed,
                    workspace_root,
                } => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=providerSession session_id={} resumed={} workspace_root={}",
                        req.run_id,
                        profile.id,
                        session_id,
                        resumed,
                        workspace_root
                    );
                    *seq += 1;
                    emitted = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::ProviderSession {
                            session_id,
                            resumed,
                            workspace_root,
                            thread_session_bound: false,
                            binding_mode: String::new(),
                        },
                    });
                }
                crate::ai::models::ProviderChunk::ProviderEvent {
                    category,
                    title,
                    detail,
                    data,
                } => {
                    let diagnostic = format!("{category}: {title} {}", detail.trim());
                    if diagnostic.to_ascii_lowercase().contains("cancel")
                        || diagnostic.to_ascii_lowercase().contains("error")
                        || matches!(category.as_str(), "mcp" | "tool" | "provider")
                    {
                        last_provider_detail = Some(diagnostic);
                    }
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=providerEvent category={} title={}",
                        req.run_id,
                        profile.id,
                        category,
                        title
                    );
                    *seq += 1;
                    emitted = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::ProviderEvent {
                            category,
                            title,
                            detail,
                            data,
                        },
                    });
                }
                crate::ai::models::ProviderChunk::PageSwitched { event } => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=pageSwitched from={} to={}",
                        req.run_id,
                        profile.id,
                        event.from_page_path,
                        event.to_page_path
                    );
                    *seq += 1;
                    emitted = true;
                    emitted_substantive = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::PageSwitched { event },
                    });
                }
                crate::ai::models::ProviderChunk::ActionRequest { request } => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=actionRequest action_id={} action_key={}",
                        req.run_id,
                        profile.id,
                        request.action_id,
                        request.action_key
                    );
                    *seq += 1;
                    emitted = true;
                    emitted_substantive = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::ActionRequest { request },
                    });
                }
                crate::ai::models::ProviderChunk::ActionStatus {
                    action_id,
                    status,
                    output,
                    error,
                } => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=actionStatus action_id={} status={}",
                        req.run_id,
                        profile.id,
                        action_id,
                        status
                    );
                    *seq += 1;
                    emitted = true;
                    emitted_substantive = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::ActionStatus {
                            action_id,
                            status,
                            output,
                            error,
                        },
                    });
                }
                crate::ai::models::ProviderChunk::TextDelta(delta) => {
                    if delta.is_empty() {
                        continue;
                    }
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=textDelta delta_len={}",
                        req.run_id,
                        profile.id,
                        delta.len()
                    );
                    assistant_text.push_str(&delta);
                    if live_text_mode
                        && maybe_emit_live_assistant_text(
                            tx,
                            &req.run_id,
                            seq,
                            &req.message,
                            &assistant_text,
                            &mut forwarded_text_bytes,
                        )
                    {
                        emitted = true;
                    }
                    emitted_substantive = true;
                }
                crate::ai::models::ProviderChunk::ToolCall(call) => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=toolCall call_id={} tool_name={}",
                        req.run_id,
                        profile.id,
                        call.id,
                        call.name
                    );
                    emit_step_update(
                        tx,
                        &req.run_id,
                        seq,
                        update_step(
                            &mut plan.execute_step,
                            AgentStepStatus::Running,
                            format!("正在调用工具 {}", call.name),
                            Some(json!({
                                "toolCallId": call.id,
                                "toolName": call.name,
                            })),
                        ),
                    );
                    tool_calls.push(call.clone());
                    *seq += 1;
                    emitted = true;
                    emitted_substantive = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::ToolCall { call },
                    });
                }
                crate::ai::models::ProviderChunk::Completed => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=completed text_len={} tool_calls={}",
                        req.run_id,
                        profile.id,
                        assistant_text.len(),
                        tool_calls.len()
                    );
                    break;
                }
                crate::ai::models::ProviderChunk::Canceled => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=canceled",
                        req.run_id,
                        profile.id
                    );
                    return Ok(ProviderAttempt::Canceled);
                }
                crate::ai::models::ProviderChunk::Error(message) => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=error emitted={} emitted_substantive={} message={}",
                        req.run_id,
                        profile.id,
                        emitted,
                        emitted_substantive,
                        message
                    );
                    if emitted_substantive {
                        return Err(AppError::Other(message));
                    }
                    return Ok(ProviderAttempt::RetryNextProvider(message));
                }
            }
        }

        if tool_calls.is_empty() {
            let terminal_evidence = if *tool_turns > 0 {
                extract_latest_terminal_output(messages.as_slice())
            } else {
                None
            };
            if let Some(evidence) = terminal_evidence.as_ref() {
                assistant_text = bind_assistant_to_terminal_output(assistant_text, evidence);
            }
            if assistant_text.trim().is_empty() {
                let message = if let Some(detail) = last_provider_detail {
                    format!(
                        "AI provider `{}` returned an empty response: {}",
                        profile.name, detail
                    )
                } else {
                    format!("AI provider `{}` returned an empty response", profile.name)
                };
                log::info!(
                    "[ai-gateway] provider attempt empty completion run_id={} provider_id={} message={}",
                    req.run_id,
                    profile.id,
                    message
                );
                return Ok(ProviderAttempt::RetryNextProvider(message));
            }
            log::info!(
                "[ai-gateway] provider attempt done without tools run_id={} provider_id={} text_len={}",
                req.run_id,
                profile.id,
                assistant_text.len()
            );
            if !assistant_text.is_empty() {
                let final_delta = if forwarded_text_bytes == 0 {
                    Some(assistant_text.clone())
                } else {
                    assistant_text
                        .get(forwarded_text_bytes..)
                        .map(str::to_string)
                        .filter(|value| !value.is_empty())
                };
                if let Some(delta) = final_delta {
                    *seq += 1;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::TextDelta { delta },
                    });
                }
            }
            let text_length = assistant_text.chars().count();
            emit_step_update(
                tx,
                &req.run_id,
                seq,
                update_step(
                    &mut plan.execute_step,
                    AgentStepStatus::Succeeded,
                    format!(
                        "已完成执行，Provider {} 输出 {} 个字符",
                        profile.name, text_length
                    ),
                    Some(json!({
                        "providerId": profile.id,
                        "providerKind": provider_kind_label(profile.kind),
                        "textLength": text_length,
                    })),
                ),
            );
            return Ok(ProviderAttempt::Completed);
        }

        if *tool_turns >= MAX_TOOL_TURNS {
            log::info!(
                "[ai-gateway] tool turn limit hit run_id={} provider_id={} tool_turns={}",
                req.run_id,
                profile.id,
                tool_turns
            );
            return Err(AppError::Other(
                "AI tool loop exceeded the maximum number of turns".to_string(),
            ));
        }

        messages.push(LlmMessage {
            role: "assistant".to_string(),
            content: assistant_text,
            tool_calls: tool_calls.clone(),
            tool_call_id: None,
            tool_name: None,
            is_error: false,
        });

        for call in tool_calls {
            log::info!(
                "[ai-gateway] tool execute run_id={} provider_id={} call_id={} tool_name={}",
                req.run_id,
                profile.id,
                call.id,
                call.name
            );
            let mut action_request: Option<crate::ai::models::PageActionRequestDto> = None;
            let (output, is_error, status_label, error_text) = if call.name == "page_action" {
                let request = build_page_action_request(req, &call, !*mutating_confirmation_used)?;
                action_request = Some(request.clone());
                *seq += 1;
                let _ = tx.send(ChatChunk::Chunk {
                    run_id: req.run_id.clone(),
                    seq: *seq,
                    payload: ChatChunkPayload::ActionRequest {
                        request: request.clone(),
                    },
                });
                let receiver = self
                    .runs
                    .register_action_waiter(&req.run_id, &request.action_id);
                match wait_page_action_result(&self.runs, &req.run_id, receiver).await {
                    Ok(result) => {
                        if request.mutating && result.status != "rejected" {
                            *mutating_confirmation_used = true;
                        }
                        let mut output = result.output;
                        if !result.error.trim().is_empty() && output == Value::Null {
                            output = json!({ "message": result.error });
                        }
                        (
                            output,
                            result.status == "failed" || result.status == "rejected",
                            result.status,
                            result.error,
                        )
                    }
                    Err(error) => (
                        json!({ "message": error.to_string() }),
                        true,
                        "failed".to_string(),
                        error.to_string(),
                    ),
                }
            } else {
                (
                    json!({ "message": format!("Unsupported AI tool `{}`", call.name) }),
                    true,
                    "failed".to_string(),
                    format!("Unsupported AI tool `{}`", call.name),
                )
            };
            if self.runs.is_canceled(&req.run_id) {
                return Ok(ProviderAttempt::Canceled);
            }
            log::info!(
                "[ai-gateway] tool result run_id={} provider_id={} call_id={} tool_name={} is_error={}",
                req.run_id,
                profile.id,
                call.id,
                call.name,
                is_error
            );
            *seq += 1;
            let _ = tx.send(ChatChunk::Chunk {
                run_id: req.run_id.clone(),
                seq: *seq,
                payload: ChatChunkPayload::ActionStatus {
                    action_id: call.id.clone(),
                    status: status_label.clone(),
                    output: output.clone(),
                    error: error_text.clone(),
                },
            });
            *seq += 1;
            let _ = tx.send(ChatChunk::Chunk {
                run_id: req.run_id.clone(),
                seq: *seq,
                payload: ChatChunkPayload::ToolResult {
                    call_id: call.id.clone(),
                    tool_name: call.name.clone(),
                    output: output.clone(),
                    is_error,
                },
            });
            emit_step_update(
                tx,
                &req.run_id,
                seq,
                update_step(
                    &mut plan.execute_step,
                    AgentStepStatus::Running,
                    if is_error {
                        format!("工具 {} 执行失败，正在继续评估结果", call.name)
                    } else {
                        format!("工具 {} 执行完成，继续生成结果", call.name)
                    },
                    Some(json!({
                        "toolCallId": call.id,
                        "toolName": call.name,
                        "isError": is_error,
                        "actionRequested": action_request.is_some(),
                    })),
                ),
            );
            messages.push(LlmMessage {
                role: "tool".to_string(),
                content: stringify_tool_output(&output),
                tool_calls: Vec::new(),
                tool_call_id: Some(call.id),
                tool_name: Some(call.name),
                is_error,
            });
        }

        *tool_turns += 1;
        emit_step_update(
            tx,
            &req.run_id,
            seq,
            update_step(
                &mut plan.execute_step,
                AgentStepStatus::Running,
                format!("已完成第 {} 轮工具调用，继续请求模型", *tool_turns),
                Some(json!({
                    "toolTurns": *tool_turns,
                })),
            ),
        );
        Ok(ProviderAttempt::RetryCurrentProvider)
    }

    pub(super) fn resolve_candidates(
        &self,
        req: &ChatRequest,
    ) -> Result<Vec<crate::ai::models::ProviderProfileDto>> {
        if let Some(provider_id) = req.provider_id.as_deref() {
            let profile = provider_repo::get_provider_profile(provider_id)?
                .ok_or_else(|| AppError::Other(format!("Unknown AI provider `{provider_id}`")))?;
            if !profile.enabled {
                return Err(AppError::Other(format!(
                    "AI provider `{}` is disabled",
                    profile.name
                )));
            }
            return Ok(vec![self.prepare_profile(profile)?]);
        }

        let profiles = provider_repo::enabled_provider_profiles()?;
        let order = match req.task_hint {
            ChatTaskHint::Code => [
                ProviderKind::Codex,
                ProviderKind::ClaudeCode,
                ProviderKind::Local,
            ],
            ChatTaskHint::General => [
                ProviderKind::ClaudeCode,
                ProviderKind::Local,
                ProviderKind::Codex,
            ],
        };

        let mut results = Vec::new();
        for kind in order {
            for profile in &profiles {
                if profile.kind == kind {
                    results.push(self.prepare_profile(profile.clone())?);
                }
            }
        }
        Ok(results)
    }

    pub(super) fn prepare_profile(
        &self,
        profile: crate::ai::models::ProviderProfileDto,
    ) -> Result<crate::ai::models::ProviderProfileDto> {
        if profile.kind == ProviderKind::Codex {
            crate::ai::provider::codex_cli::hydrate_profile(profile)
        } else {
            Ok(profile)
        }
    }

    pub(super) fn provider_for(&self, kind: ProviderKind) -> Arc<dyn AiProvider> {
        match kind {
            ProviderKind::Codex => self.codex.clone(),
            ProviderKind::ClaudeCode => self.claude.clone(),
            ProviderKind::Local => self.local.clone(),
        }
    }

    pub(super) fn build_conversation(&self, req: &ChatRequest) -> Result<Vec<LlmMessage>> {
        let mut messages = if let Some(thread_id) = req.thread_id.as_deref() {
            chat_repo::list_messages(thread_id)?
                .into_iter()
                .filter_map(|message| {
                    let role = message.role.trim().to_string();
                    if !matches!(role.as_str(), "system" | "user" | "assistant") {
                        return None;
                    }
                    if role == "assistant" && message.content.trim().is_empty() {
                        return None;
                    }
                    Some(LlmMessage {
                        role,
                        content: message.content,
                        tool_calls: Vec::new(),
                        tool_call_id: None,
                        tool_name: None,
                        is_error: false,
                    })
                })
                .collect::<Vec<_>>()
        } else {
            Vec::new()
        };

        let has_current_user = messages
            .last()
            .is_some_and(|message| message.role == "user" && message.content == req.message);
        if !has_current_user {
            messages.push(LlmMessage {
                role: "user".to_string(),
                content: req.message.clone(),
                tool_calls: Vec::new(),
                tool_call_id: None,
                tool_name: None,
                is_error: false,
            });
        }
        Ok(messages)
    }
}

const ACTION_WAIT_TIMEOUT_SECS: u64 = 300;

async fn wait_page_action_result(
    runs: &RunRegistry,
    run_id: &str,
    mut receiver: tokio::sync::oneshot::Receiver<crate::ai::models::PageActionResultDto>,
) -> Result<crate::ai::models::PageActionResultDto> {
    let wait_loop = async {
        loop {
            tokio::select! {
                result = &mut receiver => {
                    return result.map_err(|_| AppError::Other("AI page action channel closed".to_string()));
                }
                _ = tokio::time::sleep(std::time::Duration::from_millis(200)) => {
                    if runs.is_canceled(run_id) {
                        return Err(AppError::Other("AI run canceled while waiting for page action".to_string()));
                    }
                }
            }
        }
    };
    tokio::time::timeout(
        std::time::Duration::from_secs(ACTION_WAIT_TIMEOUT_SECS),
        wait_loop,
    )
    .await
    .map_err(|_| AppError::Other("AI page action timed out".to_string()))?
}
