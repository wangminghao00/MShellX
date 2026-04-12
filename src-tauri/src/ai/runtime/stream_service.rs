use std::collections::HashMap;

use futures_util::StreamExt;
use serde_json::json;

use crate::ai::gateway::AiGateway;
use crate::ai::models::{
    AgentRunStatus, AgentStepStatus, AiRunSnapshotDto, AiStreamStartRequestDto,
    AiStreamStartResultDto, ChatChunk, ChatChunkPayload, PageActionResultDto,
};
use crate::ai::repo::{chat_repo, run_event_repo, run_repo};
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;

use super::{RunRegistry, ThreadService};
use super::stream_codex_bindings::{
    apply_provider_runtime_metadata, apply_thread_session_binding_runtime_metadata,
    extract_provider_session_id, handle_codex_thread_session_clear_event,
    record_codex_thread_session_binding, should_extract_codex_session,
};

#[derive(Clone)]
pub struct StreamService {
    gateway: AiGateway,
    threads: ThreadService,
    runs: RunRegistry,
    realtime: WebSocketService,
}

impl StreamService {
    pub fn new(
        gateway: AiGateway,
        threads: ThreadService,
        runs: RunRegistry,
        realtime: WebSocketService,
    ) -> Self {
        Self {
            gateway,
            threads,
            runs,
            realtime,
        }
    }

    pub async fn start_stream(
        &self,
        request: AiStreamStartRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        let (chat_request, result) = self.threads.begin_run(request)?;
        log::info!(
            "[ai-stream] start run_id={} thread_id={} provider_id={} provider_mode={} task_hint={} message_len={}",
            chat_request.run_id,
            chat_request.thread_id.as_deref().unwrap_or(""),
            chat_request.provider_id.as_deref().unwrap_or("auto"),
            provider_mode_label(chat_request.provider_mode),
            task_hint_label(chat_request.task_hint),
            chat_request.message.len()
        );
        self.runs.ensure(&chat_request.run_id);

        let run_id = chat_request.run_id.clone();
        let service = self.clone();
        tokio::spawn(async move {
            if let Err(error) = service.process_stream(chat_request).await {
                let message = error.to_string();
                log::info!(
                    "[ai-stream] task failed run_id={} error={}",
                    run_id,
                    message
                );
                let _ = service.finish_failed(&run_id, &message);
                service.runs.clear_process(&run_id);
                service
                    .realtime
                    .broadcast_ai_chunk(ChatChunk::Error { run_id, message });
            }
        });

        Ok(result)
    }

    pub fn cancel_stream(&self, run_id: &str) -> Result<()> {
        log::info!("[ai-stream] cancel requested run_id={}", run_id);
        self.runs.cancel(run_id);
        Ok(())
    }

    pub fn cancel_all(&self) {
        self.runs.cancel_all();
    }

    pub fn submit_action_result(&self, result: PageActionResultDto) -> Result<()> {
        let run_id = result.run_id.clone();
        log::info!(
            "[ai-stream] action submit run_id={} action_id={} status={}",
            run_id,
            result.action_id,
            result.status
        );
        if self.runs.submit_action_result(&run_id, result.clone()) {
            if let Some(mut run) = run_repo::get_run(&run_id)? {
                run.page_context = result.page_context;
                run.updated_at = crate::utils::unix_timestamp_ms() as i64;
                run_repo::upsert_run(&run)?;
            }
            Ok(())
        } else {
            Err(AppError::Other(
                "AI page action is no longer pending or run is unavailable".to_string(),
            ))
        }
    }

    pub fn get_stream_detail(&self, run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
        self.threads.get_stream_detail(run_id, &self.runs)
    }

    pub fn recover_incomplete_runs(&self) -> Result<()> {
        self.threads.mark_restart_interrupted_runs()
    }

    async fn process_stream(&self, request: crate::ai::models::ChatRequest) -> Result<()> {
        let run_id = request.run_id.clone();
        let thread_id = request.thread_id.clone().unwrap_or_default();
        let assistant_id = chat_repo::list_messages(&thread_id)?
            .into_iter()
            .find(|message| {
                message.run_id.as_deref() == Some(run_id.as_str()) && message.role == "assistant"
            })
            .map(|message| message.id)
            .unwrap_or_default();

        log::info!(
            "[ai-stream] process begin run_id={} thread_id={} has_assistant_message={}",
            run_id,
            thread_id,
            !assistant_id.is_empty()
        );

        let mut stream = self.gateway.chat_stream(request).await;
        let mut answer = String::new();
        let mut tool_records = HashMap::<String, (String, String)>::new();
        let mut next_step_order = run_repo::list_steps(&run_id)?.len() as i64 + 1;
        let mut chunk_count = 0_u64;
        let mut text_delta_count = 0_u64;
        let mut provider_event_count = 0_u64;

        while let Some(chunk) = stream.next().await {
            if self.runs.is_canceled(&run_id) {
                log::info!("[ai-stream] canceled before apply run_id={}", run_id);
                self.finish_canceled(&run_id)?;
                self.runs.clear_process(&run_id);
                self.realtime.broadcast_ai_chunk(ChatChunk::Canceled {
                    run_id: run_id.clone(),
                });
                return Ok(());
            }

            match chunk {
                ChatChunk::Chunk {
                    run_id: chunk_run_id,
                    seq,
                    mut payload,
                } => {
                    ensure_run_record_exists(&run_id)?;
                    chunk_count += 1;
                    match &payload {
                        ChatChunkPayload::TextDelta { .. } => text_delta_count += 1,
                        ChatChunkPayload::ProviderEvent { .. } => provider_event_count += 1,
                        _ => {}
                    }
                    log::info!(
                        "[ai-stream] chunk run_id={} seq={} {}",
                        run_id,
                        seq,
                        payload_summary(&payload)
                    );
                    self.apply_chunk(
                        &run_id,
                        seq,
                        &assistant_id,
                        &mut answer,
                        &mut tool_records,
                        &mut next_step_order,
                        &mut payload,
                    )?;
                    self.runs.set_last_seq(&run_id, seq);
                    self.realtime.broadcast_ai_chunk(ChatChunk::Chunk {
                        run_id: chunk_run_id,
                        seq,
                        payload,
                    });
                }
                ChatChunk::Done { .. } => {
                    log::info!(
                        "[ai-stream] done run_id={} answer_len={} chunks={} text_deltas={} provider_events={}",
                        run_id,
                        answer.len(),
                        chunk_count,
                        text_delta_count,
                        provider_event_count
                    );
                    self.finish_succeeded(&run_id, &answer)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(ChatChunk::Done {
                        run_id: run_id.clone(),
                    });
                    return Ok(());
                }
                ChatChunk::Error { message, .. } => {
                    log::info!(
                        "[ai-stream] error run_id={} message={} chunks={} text_deltas={} provider_events={}",
                        run_id,
                        message,
                        chunk_count,
                        text_delta_count,
                        provider_event_count
                    );
                    self.finish_failed(&run_id, &message)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(ChatChunk::Error {
                        run_id: run_id.clone(),
                        message,
                    });
                    return Ok(());
                }
                ChatChunk::Canceled { .. } => {
                    log::info!(
                        "[ai-stream] canceled run_id={} chunks={} text_deltas={} provider_events={}",
                        run_id,
                        chunk_count,
                        text_delta_count,
                        provider_event_count
                    );
                    self.finish_canceled(&run_id)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(ChatChunk::Canceled {
                        run_id: run_id.clone(),
                    });
                    return Ok(());
                }
            }
        }

        let message = if answer.trim().is_empty() {
            "AI gateway stream ended unexpectedly before terminal event".to_string()
        } else {
            "AI gateway stream ended unexpectedly after partial output".to_string()
        };
        log::warn!(
            "[ai-stream] provider stream exhausted unexpectedly run_id={} answer_len={} chunks={} text_deltas={} provider_events={} message={}",
            run_id,
            answer.len(),
            chunk_count,
            text_delta_count,
            provider_event_count,
            message
        );
        self.finish_failed(&run_id, &message)?;
        self.runs.clear_process(&run_id);
        self.realtime
            .broadcast_ai_chunk(ChatChunk::Error { run_id, message });
        Ok(())
    }

    fn apply_chunk(
        &self,
        run_id: &str,
        seq: u64,
        assistant_id: &str,
        answer: &mut String,
        tool_records: &mut HashMap<String, (String, String)>,
        next_step_order: &mut i64,
        payload: &mut ChatChunkPayload,
    ) -> Result<()> {
        match payload {
            ChatChunkPayload::StepUpdated { step } => {
                if step.run_id.trim() != run_id {
                    log::warn!(
                        "[ai-stream] fix mismatched step run_id run_id={} step_run_id={} step_id={}",
                        run_id,
                        step.run_id,
                        step.id
                    );
                    step.run_id = run_id.to_string();
                }
                run_repo::upsert_step(&step)?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ProviderSelected { snapshot } => {
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    run.provider_snapshot = snapshot.clone();
                    mark_run_progress(&mut run, seq);
                    if let Some(binding) = record_codex_thread_session_binding(run_id, seq, &run) {
                        apply_thread_session_binding_runtime_metadata(&mut run, &binding);
                    }
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ProviderSession {
                session_id,
                resumed,
                workspace_root,
                thread_session_bound,
                binding_mode,
            } => {
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    let mut runtime = run.runtime_metadata;
                    runtime["codexSessionId"] = json!(session_id.as_str());
                    runtime["sessionResumed"] = json!(*resumed);
                    if !workspace_root.trim().is_empty() {
                        runtime["workspaceRoot"] = json!(workspace_root.as_str());
                    }
                    run.runtime_metadata = runtime;
                    mark_run_progress(&mut run, seq);
                    if let Some(binding) = record_codex_thread_session_binding(run_id, seq, &run) {
                        apply_thread_session_binding_runtime_metadata(&mut run, &binding);
                        *thread_session_bound = true;
                        *binding_mode = if binding.resumed {
                            "resumed".to_string()
                        } else {
                            "fresh".to_string()
                        };
                    }
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ProviderEvent {
                category,
                title,
                detail,
                data,
            } => {
                run_event_repo::append_run_event(run_id, seq, &category, &title, &detail, &data)?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    apply_provider_runtime_metadata(&mut run, &data);
                    let handled_codex_session_clear = if run.provider_snapshot.provider_kind
                        == Some(crate::ai::models::ProviderKind::Codex)
                    {
                        handle_codex_thread_session_clear_event(&mut run, &title, data)
                    } else {
                        false
                    };
                    if !handled_codex_session_clear
                        && run.provider_snapshot.provider_kind
                            == Some(crate::ai::models::ProviderKind::Codex)
                        && should_extract_codex_session(&category, &title, &detail)
                    {
                        if let Some(session_id) =
                            extract_provider_session_id(&data, run.runtime_metadata.clone())
                        {
                            run.runtime_metadata["codexSessionId"] = json!(session_id.clone());
                            if let Some(binding) =
                                record_codex_thread_session_binding(run_id, seq, &run)
                            {
                                apply_thread_session_binding_runtime_metadata(&mut run, &binding);
                                if !data.is_object() {
                                    *data = json!({});
                                }
                                if let Some(object) = data.as_object_mut() {
                                    object.insert("threadSessionBound".to_string(), json!(true));
                                    object.insert(
                                        "bindingMode".to_string(),
                                        json!(if binding.resumed { "resumed" } else { "fresh" }),
                                    );
                                }
                            }
                            log::info!(
                                "[ai-stream] provider event session extracted run_id={} session_id={}",
                                run_id,
                                session_id
                            );
                        }
                    }
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::PageSwitched { event } => {
                run_event_repo::append_run_event(
                    run_id,
                    seq,
                    "page_switched",
                    "页面已切换",
                    &format!("{} -> {}", event.from_page_path, event.to_page_path),
                    &serde_json::to_value(event).unwrap_or_else(|_| json!({})),
                )?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ActionRequest { request } => {
                let event_data =
                    serde_json::to_value(request.clone()).unwrap_or_else(|_| json!({}));
                run_event_repo::append_run_event(
                    run_id,
                    seq,
                    "action_requested",
                    &request.title,
                    &request.action_key,
                    &event_data,
                )?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ActionStatus {
                action_id,
                status,
                output,
                error,
            } => {
                run_event_repo::append_run_event(
                    run_id,
                    seq,
                    "action_status",
                    &status,
                    &action_id,
                    &json!({
                        "actionId": action_id,
                        "status": status,
                        "output": output,
                        "error": error,
                    }),
                )?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::TextDelta { delta } => {
                answer.push_str(&delta);
                if !assistant_id.is_empty() {
                    if let Some(mut assistant) = chat_repo::get_message(assistant_id)? {
                        assistant.content = answer.clone();
                        assistant.status = "running".to_string();
                        chat_repo::upsert_message(&assistant)?;
                    }
                }
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    run.answer = answer.clone();
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ToolCall { call } => {
                let mut step =
                    run_repo::new_step(run_id.to_string(), *next_step_order, "tool", &call.name);
                step.status = AgentStepStatus::Running;
                step.detail = format!("Calling {}", call.name);
                step.input = call.arguments.clone();
                run_repo::upsert_step(&step)?;

                let record = run_repo::new_tool_call(
                    run_id.to_string(),
                    step.id.clone(),
                    call.name.clone(),
                    call.arguments.clone(),
                );
                run_repo::upsert_tool_call(&record)?;
                tool_records.insert(call.id.clone(), (step.id, record.id));
                *next_step_order += 1;
            }
            ChatChunkPayload::ToolResult {
                call_id,
                tool_name,
                output,
                is_error,
            } => {
                if let Some((step_id, record_id)) = tool_records.get(call_id.as_str()).cloned() {
                    if let Some(mut step) = run_repo::list_steps(run_id)?
                        .into_iter()
                        .find(|step| step.id == step_id)
                    {
                        step.status = if *is_error {
                            AgentStepStatus::Failed
                        } else {
                            AgentStepStatus::Succeeded
                        };
                        step.detail = if *is_error {
                            format!("{} failed", tool_name)
                        } else {
                            format!("{} completed", tool_name)
                        };
                        step.output = output.clone();
                        step.updated_at = crate::utils::unix_timestamp_ms() as i64;
                        step.finished_at = Some(step.updated_at);
                        run_repo::upsert_step(&step)?;
                    }
                    if let Some(mut record) = run_repo::list_tool_calls(run_id)?
                        .into_iter()
                        .find(|record| record.id == record_id)
                    {
                        record.status = if *is_error {
                            "failed".to_string()
                        } else {
                            "succeeded".to_string()
                        };
                        record.output = output.clone();
                        record.updated_at = crate::utils::unix_timestamp_ms() as i64;
                        run_repo::upsert_tool_call(&record)?;
                    }
                } else {
                    let mut step = run_repo::new_step(
                        run_id.to_string(),
                        *next_step_order,
                        "tool",
                        tool_name.as_str(),
                    );
                    step.status = if *is_error {
                        AgentStepStatus::Failed
                    } else {
                        AgentStepStatus::Succeeded
                    };
                    step.detail = if *is_error {
                        format!("{} failed", tool_name)
                    } else {
                        format!("{} completed", tool_name)
                    };
                    step.output = output.clone();
                    step.finished_at = Some(step.updated_at);
                    run_repo::upsert_step(&step)?;

                    let mut record = run_repo::new_tool_call(
                        run_id.to_string(),
                        step.id.clone(),
                        tool_name.to_string(),
                        json!({}),
                    );
                    record.status = if *is_error {
                        "failed".to_string()
                    } else {
                        "succeeded".to_string()
                    };
                    record.output = output.clone();
                    run_repo::upsert_tool_call(&record)?;
                    *next_step_order += 1;
                }
            }
        }
        Ok(())
    }

    fn finish_succeeded(&self, run_id: &str, answer: &str) -> Result<()> {
        log::info!(
            "[ai-stream] finish succeeded run_id={} answer_len={}",
            run_id,
            answer.len()
        );
        self.threads
            .mark_run_finished(run_id, AgentRunStatus::Succeeded, answer, "", "done")
    }

    fn finish_failed(&self, run_id: &str, error: &str) -> Result<()> {
        log::info!(
            "[ai-stream] finish failed run_id={} error={}",
            run_id,
            error
        );
        self.settle_open_steps(run_id, AgentStepStatus::Failed, "执行失败")?;
        self.threads
            .mark_run_finished(run_id, AgentRunStatus::Failed, "", error, "error")
    }

    fn finish_canceled(&self, run_id: &str) -> Result<()> {
        log::info!("[ai-stream] finish canceled run_id={}", run_id);
        self.settle_open_steps(run_id, AgentStepStatus::Canceled, "执行已取消")?;
        self.threads
            .mark_run_finished(run_id, AgentRunStatus::Canceled, "", "", "canceled")
    }

    fn settle_open_steps(&self, run_id: &str, status: AgentStepStatus, detail: &str) -> Result<()> {
        for mut step in run_repo::list_steps(run_id)? {
            if matches!(
                step.status,
                AgentStepStatus::Succeeded | AgentStepStatus::Failed | AgentStepStatus::Canceled
            ) {
                continue;
            }
            let now = crate::utils::unix_timestamp_ms() as i64;
            step.status = status;
            step.detail = detail.to_string();
            step.updated_at = now;
            step.finished_at = Some(now);
            run_repo::upsert_step(&step)?;
        }
        Ok(())
    }
}

fn payload_summary(payload: &ChatChunkPayload) -> String {
    match payload {
        ChatChunkPayload::StepUpdated { step } => format!(
            "payload=stepUpdated step_id={} step_type={} status={:?} title={}",
            step.id, step.step_type, step.status, step.title
        ),
        ChatChunkPayload::ProviderSelected { snapshot } => format!(
            "payload=providerSelected provider_id={} provider_kind={:?} model={}",
            snapshot.provider_id.as_deref().unwrap_or(""),
            snapshot.provider_kind,
            snapshot.model_snapshot
        ),
        ChatChunkPayload::ProviderSession {
            session_id,
            resumed,
            workspace_root,
            thread_session_bound,
            binding_mode,
        } => format!(
            "payload=providerSession session_id={} resumed={} workspace_root={} thread_session_bound={} binding_mode={}",
            session_id,
            resumed,
            workspace_root,
            thread_session_bound,
            binding_mode
        ),
        ChatChunkPayload::ProviderEvent {
            category,
            title,
            detail,
            ..
        } => format!(
            "payload=providerEvent category={} title={} detail_len={}",
            category,
            title,
            detail.len()
        ),
        ChatChunkPayload::PageSwitched { event } => format!(
            "payload=pageSwitched from={} to={}",
            event.from_page_path, event.to_page_path
        ),
        ChatChunkPayload::ActionRequest { request } => format!(
            "payload=actionRequest action_id={} action_key={} requires_confirmation={}",
            request.action_id, request.action_key, request.requires_confirmation
        ),
        ChatChunkPayload::ActionStatus {
            action_id,
            status,
            error,
            ..
        } => format!(
            "payload=actionStatus action_id={} status={} error_len={}",
            action_id,
            status,
            error.len()
        ),
        ChatChunkPayload::TextDelta { delta } => {
            format!("payload=textDelta delta_len={}", delta.len())
        }
        ChatChunkPayload::ToolCall { call } => format!(
            "payload=toolCall call_id={} tool_name={}",
            call.id, call.name
        ),
        ChatChunkPayload::ToolResult {
            call_id,
            tool_name,
            is_error,
            ..
        } => format!(
            "payload=toolResult call_id={} tool_name={} is_error={}",
            call_id, tool_name, is_error
        ),
    }
}

fn task_hint_label(value: crate::ai::models::ChatTaskHint) -> &'static str {
    match value {
        crate::ai::models::ChatTaskHint::Code => "code",
        crate::ai::models::ChatTaskHint::General => "general",
    }
}

fn provider_mode_label(value: crate::ai::models::ChatProviderMode) -> &'static str {
    match value {
        crate::ai::models::ChatProviderMode::Auto => "auto",
        crate::ai::models::ChatProviderMode::Explicit => "explicit",
    }
}

fn mark_run_progress(run: &mut crate::ai::models::AgentRunDto, seq: u64) {
    if !run.runtime_metadata.is_object() {
        run.runtime_metadata = json!({});
    }
    run.runtime_metadata["lastSeq"] = json!(seq);
    run.status = AgentRunStatus::Running;
    run.updated_at = crate::utils::unix_timestamp_ms() as i64;
}

fn ensure_run_record_exists(run_id: &str) -> Result<()> {
    if run_repo::get_run(run_id)?.is_some() {
        return Ok(());
    }
    Err(AppError::Database(format!(
        "AI run `{run_id}` no longer exists while streaming; data may have been reset by another process"
    )))
}

