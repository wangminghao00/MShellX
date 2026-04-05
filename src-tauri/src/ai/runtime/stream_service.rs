use std::collections::HashMap;

use futures_util::StreamExt;
use serde_json::json;

use crate::ai::gateway::AiGateway;
use crate::ai::models::{
    AgentRunStatus, AgentStepStatus, AiRunSnapshotDto, AiStreamRetryRequestDto,
    AiStreamStartRequestDto, AiStreamStartResultDto, ChatChunk, ChatChunkPayload,
};
use crate::ai::repo::{chat_repo, run_event_repo, run_repo, thread_session_repo};
use crate::errors::Result;
use crate::infrastructure::realtime::WebSocketService;

use super::{RunRegistry, ThreadService};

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
            "[ai-stream] start run_id={} thread_id={} provider_id={} task_hint={} message_len={}",
            chat_request.run_id,
            chat_request.thread_id.as_deref().unwrap_or(""),
            chat_request.provider_id.as_deref().unwrap_or("auto"),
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

    pub async fn retry_stream(
        &self,
        request: AiStreamRetryRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        log::info!("[ai-stream] retry requested run_id={}", request.run_id);
        let start = self.threads.build_retry_request(request)?;
        self.start_stream(start).await
    }

    pub fn cancel_stream(&self, run_id: &str) -> Result<()> {
        log::info!("[ai-stream] cancel requested run_id={}", run_id);
        self.runs.cancel(run_id);
        Ok(())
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

            match chunk.clone() {
                ChatChunk::Chunk { seq, payload, .. } => {
                    log::info!(
                        "[ai-stream] chunk run_id={} seq={} {}",
                        run_id,
                        seq,
                        payload_summary(&payload)
                    );
                    self.runs.set_last_seq(&run_id, seq);
                    self.apply_chunk(
                        &run_id,
                        seq,
                        &assistant_id,
                        &mut answer,
                        &mut tool_records,
                        &mut next_step_order,
                        payload,
                    )?;
                    self.realtime.broadcast_ai_chunk(chunk);
                }
                ChatChunk::Done { .. } => {
                    log::info!(
                        "[ai-stream] done run_id={} answer_len={}",
                        run_id,
                        answer.len()
                    );
                    self.finish_succeeded(&run_id, &answer)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(chunk);
                    return Ok(());
                }
                ChatChunk::Error { message, .. } => {
                    log::info!("[ai-stream] error run_id={} message={}", run_id, message);
                    self.finish_failed(&run_id, &message)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(chunk);
                    return Ok(());
                }
                ChatChunk::Canceled { .. } => {
                    log::info!("[ai-stream] canceled run_id={}", run_id);
                    self.finish_canceled(&run_id)?;
                    self.runs.clear_process(&run_id);
                    self.realtime.broadcast_ai_chunk(chunk);
                    return Ok(());
                }
            }
        }

        log::info!(
            "[ai-stream] provider stream exhausted run_id={} answer_len={}",
            run_id,
            answer.len()
        );
        self.finish_succeeded(&run_id, &answer)?;
        self.runs.clear_process(&run_id);
        self.realtime.broadcast_ai_chunk(ChatChunk::Done { run_id });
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
        payload: ChatChunkPayload,
    ) -> Result<()> {
        match payload {
            ChatChunkPayload::StepUpdated { step } => {
                run_repo::upsert_step(&step)?;
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ProviderSelected { snapshot } => {
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    run.provider_snapshot = snapshot;
                    mark_run_progress(&mut run, seq);
                    run_repo::upsert_run(&run)?;
                }
            }
            ChatChunkPayload::ProviderSession {
                session_id,
                resumed,
                workspace_root,
                mcp_bridge_state,
            } => {
                if let Some(mut run) = run_repo::get_run(run_id)? {
                    let mut runtime = run.runtime_metadata;
                    runtime["codexSessionId"] = json!(session_id);
                    runtime["sessionResumed"] = json!(resumed);
                    if !workspace_root.trim().is_empty() {
                        runtime["workspaceRoot"] = json!(workspace_root);
                    }
                    if !mcp_bridge_state.trim().is_empty() {
                        runtime["mcpBridgeState"] = json!(mcp_bridge_state);
                    }
                    run.runtime_metadata = runtime;
                    mark_run_progress(&mut run, seq);
                    if let (Some(provider_id), Some(provider_kind)) = (
                        run.provider_snapshot.provider_id.as_deref(),
                        run.provider_snapshot.provider_kind,
                    ) {
                        let _ = thread_session_repo::bind_thread_session(
                            &run.thread_id,
                            provider_id,
                            provider_kind,
                            &session_id,
                            &workspace_root,
                            &run.runtime_metadata,
                        );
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
                    call.name,
                    call.arguments,
                );
                run_repo::upsert_tool_call(&record)?;
                tool_records.insert(call.id, (step.id, record.id));
                *next_step_order += 1;
            }
            ChatChunkPayload::ToolResult {
                call_id,
                tool_name,
                output,
                is_error,
            } => {
                if let Some((step_id, record_id)) = tool_records.get(&call_id).cloned() {
                    if let Some(mut step) = run_repo::list_steps(run_id)?
                        .into_iter()
                        .find(|step| step.id == step_id)
                    {
                        step.status = if is_error {
                            AgentStepStatus::Failed
                        } else {
                            AgentStepStatus::Succeeded
                        };
                        step.detail = if is_error {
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
                        record.status = if is_error {
                            "failed".to_string()
                        } else {
                            "succeeded".to_string()
                        };
                        record.output = output;
                        record.updated_at = crate::utils::unix_timestamp_ms() as i64;
                        run_repo::upsert_tool_call(&record)?;
                    }
                } else {
                    let mut step = run_repo::new_step(
                        run_id.to_string(),
                        *next_step_order,
                        "tool",
                        &tool_name,
                    );
                    step.status = if is_error {
                        AgentStepStatus::Failed
                    } else {
                        AgentStepStatus::Succeeded
                    };
                    step.detail = if is_error {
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
                        tool_name,
                        json!({}),
                    );
                    record.status = if is_error {
                        "failed".to_string()
                    } else {
                        "succeeded".to_string()
                    };
                    record.output = output;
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
            mcp_bridge_state,
        } => format!(
            "payload=providerSession session_id={} resumed={} workspace_root={} mcp_bridge_state={}",
            session_id, resumed, workspace_root, mcp_bridge_state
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

fn mark_run_progress(run: &mut crate::ai::models::AgentRunDto, seq: u64) {
    if !run.runtime_metadata.is_object() {
        run.runtime_metadata = json!({});
    }
    run.runtime_metadata["lastSeq"] = json!(seq);
    run.status = AgentRunStatus::Running;
    run.updated_at = crate::utils::unix_timestamp_ms() as i64;
}
