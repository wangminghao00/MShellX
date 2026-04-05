use super::helpers::{
    emit_step_update, provider_kind_label, stringify_compact, stringify_tool_output,
    task_hint_label,
};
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
    ) -> Result<ProviderAttempt> {
        let mut assistant_text = String::new();
        let mut tool_calls = Vec::new();
        let mut emitted = false;
        let mut response_started = false;
        let mut last_provider_detail: Option<String> = None;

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
                    mcp_bridge_state,
                } => {
                    log::info!(
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=providerSession session_id={} resumed={} workspace_root={} mcp_bridge_state={}",
                        req.run_id,
                        profile.id,
                        session_id,
                        resumed,
                        workspace_root,
                        mcp_bridge_state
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
                            mcp_bridge_state,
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
                    if !response_started {
                        emit_step_update(
                            tx,
                            &req.run_id,
                            seq,
                            update_step(
                                &mut plan.response_step,
                                AgentStepStatus::Running,
                                format!(
                                    "正在通过 {} 生成流式答复",
                                    provider_kind_label(profile.kind)
                                ),
                                None,
                            ),
                        );
                        response_started = true;
                    }
                    assistant_text.push_str(&delta);
                    *seq += 1;
                    emitted = true;
                    let _ = tx.send(ChatChunk::Chunk {
                        run_id: req.run_id.clone(),
                        seq: *seq,
                        payload: ChatChunkPayload::TextDelta { delta },
                    });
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
                        "[ai-gateway] provider chunk run_id={} provider_id={} kind=error emitted={} message={}",
                        req.run_id,
                        profile.id,
                        emitted,
                        message
                    );
                    if emitted {
                        return Err(AppError::Other(message));
                    }
                    return Ok(ProviderAttempt::RetryNextProvider(message));
                }
            }
        }

        if tool_calls.is_empty() {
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
            emit_step_update(
                tx,
                &req.run_id,
                seq,
                update_step(
                    &mut plan.response_step,
                    AgentStepStatus::Succeeded,
                    format!("已流式输出 {} 个字符", text_length),
                    Some(json!({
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
            let result = self
                .tools
                .execute(
                    &req.run_id,
                    &req.page_context,
                    &call.name,
                    call.arguments.clone(),
                )
                .await;
            let (output, is_error) = match result {
                Ok(value) => (value, false),
                Err(error) => (json!({ "message": error.to_string() }), true),
            };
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
            codex::hydrate_profile(profile)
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

    pub(super) fn build_prompt(
        &self,
        req: &ChatRequest,
        rag_context: Option<&str>,
        plan_titles: &[String],
    ) -> String {
        let mut parts = vec![
            "You are the AI assistant for MShellX.".to_string(),
            format!("Task hint: {}", task_hint_label(req.task_hint)),
            "Answer the user's most recent request directly.".to_string(),
            "Respond in the same language as the user's most recent message unless the user explicitly asks for another language.".to_string(),
            "If the user asks to re-answer, translate, or revise a previous reply, do that instead of restarting with a generic page introduction.".to_string(),
            "Use current page context only when it materially helps the latest request.".to_string(),
            "Use the available tools when they materially help answer the user.".to_string(),
            "Follow the execution plan internally, but do not dump the plan unless the user asks for it or it materially helps the answer.".to_string(),
        ];

        if !plan_titles.is_empty() {
            parts.push("Execution plan:".to_string());
            parts.extend(
                plan_titles
                    .iter()
                    .enumerate()
                    .map(|(index, title)| format!("{}. {}", index + 1, title)),
            );
        }

        if !req.page_context.page_title.trim().is_empty()
            || !req.page_context.page_path.trim().is_empty()
        {
            parts.push(format!(
                "Current page: {} ({})",
                req.page_context.page_title.trim(),
                req.page_context.page_path.trim()
            ));
        }
        if !req.page_context.summary.trim().is_empty() {
            parts.push(format!("Page summary: {}", req.page_context.summary.trim()));
        }
        if let Some(session_id) = req.page_context.active_session_id.as_deref() {
            if !session_id.trim().is_empty() {
                parts.push(format!("Active session id: {}", session_id.trim()));
            }
        }
        if let Some(context) = rag_context.filter(|value| !value.trim().is_empty()) {
            parts.push("Knowledge context:".to_string());
            parts.push(context.to_string());
        }
        if req.page_context.selected_entity != Value::Null {
            parts.push(format!(
                "Selected entity: {}",
                stringify_compact(&req.page_context.selected_entity)
            ));
        }
        if req.page_context.data != Value::Null {
            parts.push(format!(
                "Page data: {}",
                stringify_compact(&req.page_context.data)
            ));
        }
        parts.join("\n\n")
    }
}
