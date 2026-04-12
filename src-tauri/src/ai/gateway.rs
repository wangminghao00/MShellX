mod execution;
mod execution_support;
mod helpers;
mod prompts;
mod routing;

use std::sync::Arc;

use futures_util::StreamExt;
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio_stream::wrappers::UnboundedReceiverStream;

use self::execution::ProviderAttempt;
use self::helpers::{
    candidate_summary, emit_step_update, emit_step_updates, provider_kind_label, task_hint_label,
};
use self::routing::{
    emit_route_transition_event, resolve_requested_model, resolve_requested_reasoning,
    route_failure_reason, route_selection_mode, route_selection_reason, route_selection_stage,
};
use crate::ai::agent::ToolExecutor;
use crate::ai::models::{
    AgentStepStatus, ChatChunk, ChatChunkPayload, ChatProviderMode, ChatRequest, ChatStream,
    ChatTaskHint, LlmMessage, ProviderChatRequest, ProviderKind, ProviderSnapshotDto,
    ProviderStream,
};
use crate::ai::planner::{update_step, OrchestrationPlan};
use crate::ai::provider::{
    claude_code::ClaudeCodeProvider,
    codex::CodexProvider,
    local::LocalProvider,
    AiProvider,
};
use crate::ai::rag::{Retriever, RetrieverService};
use crate::ai::repo::{chat_repo, provider_repo};
use crate::ai::runtime::RunRegistry;
use crate::errors::{AppError, Result};

const RAG_TOP_K: usize = 6;
const MAX_TOOL_TURNS: usize = 6;

#[derive(Clone)]
pub struct AiGateway {
    codex: Arc<CodexProvider>,
    claude: Arc<ClaudeCodeProvider>,
    local: Arc<LocalProvider>,
    retriever: RetrieverService,
    tools: ToolExecutor,
    runs: RunRegistry,
}

impl AiGateway {
    pub fn new(
        codex: Arc<CodexProvider>,
        claude: Arc<ClaudeCodeProvider>,
        local: Arc<LocalProvider>,
        retriever: RetrieverService,
        tools: ToolExecutor,
        runs: RunRegistry,
    ) -> Self {
        Self {
            codex,
            claude,
            local,
            retriever,
            tools,
            runs,
        }
    }

    pub async fn chat_stream(&self, req: ChatRequest) -> ChatStream {
        let (tx, rx) = mpsc::unbounded_channel();
        let gateway = self.clone();
        tokio::spawn(async move {
            gateway.run_chat(req, tx).await;
        });
        Box::pin(UnboundedReceiverStream::new(rx))
    }

    async fn run_chat(&self, req: ChatRequest, tx: mpsc::UnboundedSender<ChatChunk>) {
        log::info!(
            "[ai-gateway] run start run_id={} thread_id={} provider_id={} provider_mode={} task_hint={} message_len={}",
            req.run_id,
            req.thread_id.as_deref().unwrap_or(""),
            req.provider_id.as_deref().unwrap_or("auto"),
            route_selection_mode(&req),
            task_hint_label(req.task_hint),
            req.message.len()
        );
        let mut seq = 0_u64;
        let mut last_error = None;
        let mut plan = match OrchestrationPlan::build(&req) {
            Ok(plan) => plan,
            Err(error) => {
                let _ = tx.send(ChatChunk::Error {
                    run_id: req.run_id,
                    message: error.to_string(),
                });
                return;
            }
        };
        for step in plan.steps() {
            emit_step_update(&tx, &req.run_id, &mut seq, step);
        }
        emit_step_update(
            &tx,
            &req.run_id,
            &mut seq,
            update_step(
                &mut plan.analyze_step,
                AgentStepStatus::Running,
                "正在分析最新请求与执行约束",
                None,
            ),
        );
        if let Some(page_switched) = req.page_switched.clone() {
            seq += 1;
            let _ = tx.send(ChatChunk::Chunk {
                run_id: req.run_id.clone(),
                seq,
                payload: ChatChunkPayload::PageSwitched {
                    event: page_switched,
                },
            });
        }

        let base_messages = match self.build_conversation(&req) {
            Ok(messages) => {
                log::info!(
                    "[ai-gateway] conversation prepared run_id={} message_count={}",
                    req.run_id,
                    messages.len()
                );
                emit_step_update(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    update_step(
                        &mut plan.analyze_step,
                        AgentStepStatus::Succeeded,
                        format!(
                            "已整理最新请求与 {} 条历史消息",
                            messages.len().saturating_sub(1)
                        ),
                        Some(json!({
                            "messageCount": messages.len(),
                        })),
                    ),
                );
                messages
            }
            Err(error) => {
                log::info!(
                    "[ai-gateway] conversation failed run_id={} error={}",
                    req.run_id,
                    error
                );
                emit_step_update(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    update_step(
                        &mut plan.analyze_step,
                        AgentStepStatus::Failed,
                        format!("需求分析失败: {error}"),
                        None,
                    ),
                );
                emit_step_updates(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    plan.settle_open_steps(AgentStepStatus::Failed, "请求在分析阶段中止"),
                );
                let _ = tx.send(ChatChunk::Error {
                    run_id: req.run_id,
                    message: error.to_string(),
                });
                return;
            }
        };

        let rag_context = if let Some(rag_step) = plan.rag_step.as_mut() {
            emit_step_update(
                &tx,
                &req.run_id,
                &mut seq,
                update_step(
                    rag_step,
                    AgentStepStatus::Running,
                    "正在检索知识库上下文",
                    None,
                ),
            );
            match self.retriever.retrieve(&req.message, RAG_TOP_K).await {
                Ok(value) => {
                    log::info!(
                        "[ai-gateway] rag resolved run_id={} enabled={} context_len={}",
                        req.run_id,
                        value.is_some(),
                        value.as_deref().map_or(0, str::len)
                    );
                    let detail = if let Some(context) = value.as_deref() {
                        format!("已注入知识库上下文，命中内容长度 {}", context.len())
                    } else {
                        "未命中可用知识内容，已跳过注入".to_string()
                    };
                    emit_step_update(
                        &tx,
                        &req.run_id,
                        &mut seq,
                        update_step(
                            rag_step,
                            AgentStepStatus::Succeeded,
                            detail,
                            Some(json!({
                                "enabled": value.is_some(),
                                "contextLength": value.as_deref().map_or(0, str::len),
                            })),
                        ),
                    );
                    value
                }
                Err(error) => {
                    log::warn!("AI RAG retrieval failed for run {}: {}", req.run_id, error);
                    emit_step_update(
                        &tx,
                        &req.run_id,
                        &mut seq,
                        update_step(
                            rag_step,
                            AgentStepStatus::Succeeded,
                            format!("知识检索不可用，已跳过注入: {error}"),
                            Some(json!({
                                "enabled": false,
                                "error": error.to_string(),
                            })),
                        ),
                    );
                    None
                }
            }
        } else {
            None
        };

        emit_step_update(
            &tx,
            &req.run_id,
            &mut seq,
            update_step(
                &mut plan.execute_step,
                AgentStepStatus::Running,
                "正在选择可用模型与执行路径",
                None,
            ),
        );

        let candidates = match self.resolve_candidates(&req) {
            Ok(items) if !items.is_empty() => {
                log::info!(
                    "[ai-gateway] candidates resolved run_id={} {}",
                    req.run_id,
                    candidate_summary(&items)
                );
                items
            }
            Ok(_) => {
                log::info!("[ai-gateway] no candidates run_id={}", req.run_id);
                emit_step_update(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    update_step(
                        &mut plan.execute_step,
                        AgentStepStatus::Failed,
                        "没有可用的已启用 AI Provider",
                        None,
                    ),
                );
                emit_step_updates(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    plan.settle_open_steps(AgentStepStatus::Failed, "无法启动执行链路"),
                );
                let _ = tx.send(ChatChunk::Error {
                    run_id: req.run_id,
                    message: "No enabled AI provider is configured".to_string(),
                });
                return;
            }
            Err(error) => {
                log::info!(
                    "[ai-gateway] resolve candidates failed run_id={} error={}",
                    req.run_id,
                    error
                );
                emit_step_update(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    update_step(
                        &mut plan.execute_step,
                        AgentStepStatus::Failed,
                        format!("模型路由失败: {error}"),
                        None,
                    ),
                );
                emit_step_updates(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    plan.settle_open_steps(AgentStepStatus::Failed, "无法启动执行链路"),
                );
                let _ = tx.send(ChatChunk::Error {
                    run_id: req.run_id,
                    message: error.to_string(),
                });
                return;
            }
        };

        let tools = self.tools.definitions();

        'providers: for (candidate_index, profile) in candidates.into_iter().enumerate() {
            if self.runs.is_canceled(&req.run_id) {
                log::info!(
                    "[ai-gateway] canceled before provider run_id={}",
                    req.run_id
                );
                emit_step_updates(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    plan.settle_open_steps(AgentStepStatus::Canceled, "执行已取消"),
                );
                let _ = tx.send(ChatChunk::Canceled { run_id: req.run_id });
                return;
            }

            let model = resolve_requested_model(&req, &profile);
            if model.is_empty() {
                last_error = Some(format!(
                    "Provider `{}` is missing a default model",
                    profile.name
                ));
                log::info!(
                    "[ai-gateway] skip provider run_id={} provider_id={} reason=missing-model",
                    req.run_id,
                    profile.id
                );
                emit_step_update(
                    &tx,
                    &req.run_id,
                    &mut seq,
                    update_step(
                        &mut plan.execute_step,
                        AgentStepStatus::Running,
                        format!("{} 缺少默认模型，正在切换下一个 Provider", profile.name),
                        None,
                    ),
                );
                emit_route_transition_event(
                    &tx,
                    &req,
                    &mut seq,
                    candidate_index,
                    &profile,
                    "",
                    "",
                    "provider.skipped",
                    "skipped",
                    "missing_model",
                    last_error.as_deref().unwrap_or_default(),
                );
                let _ = provider_repo::mark_provider_failure(
                    &profile.id,
                    last_error.as_deref().unwrap_or_default(),
                );
                continue;
            }

            let reasoning = resolve_requested_reasoning(&req, &profile);
            let snapshot = ProviderSnapshotDto {
                provider_id: Some(profile.id.clone()),
                provider_kind: Some(profile.kind),
                model_snapshot: model.clone(),
                reasoning_snapshot: reasoning.clone(),
            };
            let prompt = if profile.kind == ProviderKind::Codex {
                self.build_codex_prompt(&req, rag_context.as_deref(), &plan.titles())
            } else {
                self.build_prompt(&req, rag_context.as_deref(), &plan.titles())
            };
            let tool_schema = if profile.kind == ProviderKind::Codex {
                Vec::new()
            } else {
                tools.clone()
            };
            log::info!(
                "[ai-gateway] provider selected run_id={} provider_id={} provider_kind={:?} model={} reasoning={} prompt_len={} tool_count={}",
                req.run_id,
                profile.id,
                profile.kind,
                model,
                reasoning,
                prompt.len(),
                tool_schema.len()
            );
            emit_step_update(
                &tx,
                &req.run_id,
                &mut seq,
                update_step(
                    &mut plan.execute_step,
                    AgentStepStatus::Running,
                    format!(
                        "已选择 {} Provider，使用模型 {} 执行任务",
                        provider_kind_label(profile.kind),
                        model
                    ),
                    Some(json!({
                        "providerId": profile.id,
                        "providerKind": provider_kind_label(profile.kind),
                        "model": model,
                    })),
                ),
            );
            seq += 1;
            let _ = tx.send(ChatChunk::Chunk {
                run_id: req.run_id.clone(),
                seq,
                payload: ChatChunkPayload::ProviderSelected {
                    snapshot: snapshot.clone(),
                },
            });
            seq += 1;
            let _ = tx.send(ChatChunk::Chunk {
                run_id: req.run_id.clone(),
                seq,
                payload: ChatChunkPayload::ProviderEvent {
                    category: "route".to_string(),
                    title: "provider.selected".to_string(),
                    detail: format!(
                        "mode={} stage={} provider={} model={} reasoning={}",
                        route_selection_mode(&req),
                        route_selection_stage(candidate_index),
                        profile.name,
                        model,
                        reasoning
                    ),
                    data: json!({
                        "kind": "route",
                        "status": "selected",
                        "toolName": "",
                        "sessionId": "",
                        "command": "",
                        "exitCode": Value::Null,
                        "providerId": profile.id.clone(),
                        "providerName": profile.name.clone(),
                        "providerKind": provider_kind_label(profile.kind),
                        "model": model.clone(),
                        "reasoning": reasoning.clone(),
                        "routeMode": route_selection_mode(&req),
                        "routeStage": route_selection_stage(candidate_index),
                        "routeReason": route_selection_reason(&req),
                        "taskHint": task_hint_label(req.task_hint),
                    }),
                },
            });

            let provider = self.provider_for(profile.kind);
            let mut messages = base_messages.clone();
            let mut tool_turns = 0_usize;
            let mut mutating_confirmation_used = false;

            loop {
                if self.runs.is_canceled(&req.run_id) {
                    emit_step_updates(
                        &tx,
                        &req.run_id,
                        &mut seq,
                        plan.settle_open_steps(AgentStepStatus::Canceled, "执行已取消"),
                    );
                    let _ = tx.send(ChatChunk::Canceled { run_id: req.run_id });
                    return;
                }

                let request = ProviderChatRequest {
                    run_id: req.run_id.clone(),
                    thread_id: req.thread_id.clone(),
                    provider_id: profile.id.clone(),
                    model: model.clone(),
                    reasoning_effort: snapshot.reasoning_snapshot.clone(),
                    prompt: prompt.clone(),
                    messages: messages.clone(),
                    page_context: req.page_context.clone(),
                    page_switched: req.page_switched.clone(),
                    tool_schema: tool_schema.clone(),
                    timeout_ms: profile.timeout_ms,
                };

                log::info!(
                    "[ai-gateway] provider attempt run_id={} provider_id={} tool_turn={} message_count={}",
                    req.run_id,
                    profile.id,
                    tool_turns,
                    messages.len()
                );

                let stream = match provider.stream_chat(&profile, request).await {
                    Ok(stream) => stream,
                    Err(error) => {
                        last_error = Some(error.to_string());
                        log::info!(
                            "[ai-gateway] provider open failed run_id={} provider_id={} error={}",
                            req.run_id,
                            profile.id,
                            error
                        );
                        emit_step_update(
                            &tx,
                            &req.run_id,
                            &mut seq,
                            update_step(
                                &mut plan.execute_step,
                                AgentStepStatus::Running,
                                format!(
                                    "{} 打开失败，正在切换下一个 Provider: {}",
                                    profile.name, error
                                ),
                                None,
                            ),
                        );
                        emit_route_transition_event(
                            &tx,
                            &req,
                            &mut seq,
                            candidate_index,
                            &profile,
                            &model,
                            &reasoning,
                            "provider.open_failed",
                            "failed",
                            "open_failed",
                            &error.to_string(),
                        );
                        let _ =
                            provider_repo::mark_provider_failure(&profile.id, &error.to_string());
                        continue 'providers;
                    }
                };

                match self
                    .run_provider_attempt(
                        &req,
                        &tx,
                        &profile,
                        stream,
                        &mut seq,
                        &mut plan,
                        &mut messages,
                        &mut tool_turns,
                        &mut mutating_confirmation_used,
                    )
                    .await
                {
                    Ok(ProviderAttempt::Completed) => {
                        log::info!(
                            "[ai-gateway] provider completed run_id={} provider_id={}",
                            req.run_id,
                            profile.id
                        );
                        let _ = provider_repo::mark_provider_success(&profile.id);
                        let _ = tx.send(ChatChunk::Done { run_id: req.run_id });
                        return;
                    }
                    Ok(ProviderAttempt::Canceled) => {
                        emit_step_updates(
                            &tx,
                            &req.run_id,
                            &mut seq,
                            plan.settle_open_steps(AgentStepStatus::Canceled, "执行已取消"),
                        );
                        let _ = tx.send(ChatChunk::Canceled { run_id: req.run_id });
                        return;
                    }
                    Ok(ProviderAttempt::RetryCurrentProvider) => {
                        log::info!(
                            "[ai-gateway] provider retry current run_id={} provider_id={} next_tool_turn={}",
                            req.run_id,
                            profile.id,
                            tool_turns
                        );
                        continue;
                    }
                    Ok(ProviderAttempt::RetryNextProvider(message)) => {
                        last_error = Some(message.clone());
                        log::info!(
                            "[ai-gateway] provider retry next run_id={} provider_id={} error={}",
                            req.run_id,
                            profile.id,
                            message
                        );
                        emit_step_update(
                            &tx,
                            &req.run_id,
                            &mut seq,
                            update_step(
                                &mut plan.execute_step,
                                AgentStepStatus::Running,
                                format!(
                                    "{} 执行失败，正在尝试备用 Provider: {}",
                                    profile.name, message
                                ),
                                None,
                            ),
                        );
                        emit_route_transition_event(
                            &tx,
                            &req,
                            &mut seq,
                            candidate_index,
                            &profile,
                            &model,
                            &reasoning,
                            "provider.retry_next",
                            "retrying_next_provider",
                            route_failure_reason(&message),
                            &message,
                        );
                        let _ = provider_repo::mark_provider_failure(&profile.id, &message);
                        continue 'providers;
                    }
                    Err(error) => {
                        let message = error.to_string();
                        log::info!(
                            "[ai-gateway] provider failed run_id={} provider_id={} error={}",
                            req.run_id,
                            profile.id,
                            message
                        );
                        let _ = provider_repo::mark_provider_failure(&profile.id, &message);
                        emit_step_update(
                            &tx,
                            &req.run_id,
                            &mut seq,
                            update_step(
                                &mut plan.execute_step,
                                AgentStepStatus::Failed,
                                format!("执行失败: {message}"),
                                None,
                            ),
                        );
                        emit_step_updates(
                            &tx,
                            &req.run_id,
                            &mut seq,
                            plan.settle_open_steps(AgentStepStatus::Failed, "执行链路已终止"),
                        );
                        let _ = tx.send(ChatChunk::Error {
                            run_id: req.run_id,
                            message,
                        });
                        return;
                    }
                }
            }
        }

        log::info!(
            "[ai-gateway] all providers failed run_id={} error={}",
            req.run_id,
            last_error.as_deref().unwrap_or("All AI providers failed")
        );
        emit_step_update(
            &tx,
            &req.run_id,
            &mut seq,
            update_step(
                &mut plan.execute_step,
                AgentStepStatus::Failed,
                format!(
                    "所有 Provider 均失败: {}",
                    last_error.as_deref().unwrap_or("All AI providers failed")
                ),
                None,
            ),
        );
        emit_step_updates(
            &tx,
            &req.run_id,
            &mut seq,
            plan.settle_open_steps(AgentStepStatus::Failed, "无法生成可用答复"),
        );
        let _ = tx.send(ChatChunk::Error {
            run_id: req.run_id,
            message: last_error.unwrap_or_else(|| "All AI providers failed".to_string()),
        });
    }
}

