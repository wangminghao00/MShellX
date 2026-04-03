use std::collections::VecDeque;
use std::sync::atomic::AtomicUsize;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use dashmap::DashMap;
use serde_json::{json, Value};

use crate::application::{
    ConnectionsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService,
};
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::utils::unix_timestamp_ms;

use super::agent_tools::AgentTools;
use super::codex_cli_runtime::{
    run_codex_cli, CodexCliCompletionState, CodexCliRequest, CodexCliResult, CodexCliStreamEvent,
};
use super::execution_policy_service::ExecutionPolicyService;
use super::knowledge_service::KnowledgeService;
use super::provider_router::ProviderRouter;
use super::storage;
use super::types::{
    AgentRunDto, AgentRunStatus, AgentStepDto, AgentStepStatus, AiRunEventDto, AiRunSnapshotDto,
    AiStreamRetryRequestDto, AiStreamSessionDto, AiStreamStartRequestDto, AiStreamStartResultDto,
    ChatMessageDto, ChatThreadDto, PageContextSnapshotDto, ProviderKind, ProviderProfileDto,
    ThreadDetailDto, ToolCallRecordDto,
};

const MESSAGE_FLUSH_INTERVAL: Duration = Duration::from_millis(100);
const MESSAGE_FLUSH_CHAR_THRESHOLD: usize = 48;
const RUN_EVENT_RING_LIMIT: usize = 256;

#[derive(Clone)]
pub struct RunStreamEngine {
    provider_router: ProviderRouter,
    knowledge_service: KnowledgeService,
    tools: AgentTools,
    realtime: WebSocketService,
    cancellations: Arc<DashMap<String, bool>>,
    supervisors: Arc<DashMap<String, Arc<Mutex<RunSupervisorState>>>>,
}

impl RunStreamEngine {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        provider_router: ProviderRouter,
        knowledge_service: KnowledgeService,
        execution_policy: ExecutionPolicyService,
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_exec: RemoteExecApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
        realtime: WebSocketService,
    ) -> Self {
        let cancellations = Arc::new(DashMap::new());
        let local_exec_running = Arc::new(AtomicUsize::new(0));
        let tools = AgentTools::new(
            knowledge_service.clone(),
            execution_policy,
            connections,
            runtime_sessions,
            remote_exec,
            remote_fs,
            scheduler,
            cancellations.clone(),
            local_exec_running,
        );

        Self {
            provider_router,
            knowledge_service,
            tools,
            realtime,
            cancellations,
            supervisors: Arc::new(DashMap::new()),
        }
    }

    pub fn list_threads(&self) -> Result<Vec<ChatThreadDto>> {
        storage::list_chat_threads()
    }

    pub fn get_thread_detail(&self, thread_id: &str) -> Result<Option<ThreadDetailDto>> {
        storage::get_thread_detail(thread_id)
    }

    pub fn get_stream_detail(&self, run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
        if let Some(supervisor) = self.supervisors.get(run_id) {
            let snapshot = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?
                .snapshot();
            return Ok(Some(snapshot));
        }
        self.snapshot_from_storage(run_id)
    }

    pub async fn start_stream(
        &self,
        request: AiStreamStartRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        let thread = self.resolve_thread(request.thread_id.as_deref(), &request.message)?;
        storage::upsert_chat_thread(&thread)?;

        let run = storage::new_agent_run(
            thread.id.clone(),
            request.message.clone(),
            serde_json::to_value(&request.page_context)?,
            request.chat_options.clone(),
        );
        let user_message = storage::new_chat_message(
            thread.id.clone(),
            Some(run.id.clone()),
            "user",
            request.message.clone(),
            "done",
            serde_json::to_value(&request.page_context)?,
        );
        let assistant_message = storage::new_chat_message(
            thread.id.clone(),
            Some(run.id.clone()),
            "assistant",
            String::new(),
            "running",
            Value::Null,
        );

        storage::upsert_agent_run(&run)?;
        storage::upsert_chat_message(&user_message)?;
        storage::upsert_chat_message(&assistant_message)?;

        let supervisor = Arc::new(Mutex::new(RunSupervisorState::new(
            run.clone(),
            assistant_message.clone(),
        )));
        let snapshot = supervisor
            .lock()
            .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?
            .snapshot();
        self.supervisors.insert(run.id.clone(), supervisor);
        self.realtime.store_ai_run_snapshot(snapshot.clone());

        let engine = self.clone();
        let run_id = run.id.clone();
        let assistant_message_id = assistant_message.id.clone();
        tokio::spawn(async move {
            let _ = engine.execute_run(run_id, assistant_message_id).await;
        });

        Ok(AiStreamStartResultDto {
            thread,
            run,
            user_message,
            assistant_message,
            stream_session: AiStreamSessionDto {
                run_id: snapshot.run.id.clone(),
                slot_id: "ai-run-stream".to_string(),
                session_id: snapshot.run.id.clone(),
                last_seq: snapshot.last_seq,
            },
        })
    }

    pub async fn retry_stream(
        &self,
        request: AiStreamRetryRequestDto,
    ) -> Result<AiStreamStartResultDto> {
        let run = storage::get_agent_run(&request.run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {}", request.run_id)))?;
        let page_context: PageContextSnapshotDto =
            serde_json::from_value(run.page_context.clone()).map_err(|error| {
                AppError::InvalidPayload(format!("Decode stored page context failed: {error}"))
            })?;
        self.start_stream(AiStreamStartRequestDto {
            thread_id: Some(run.thread_id),
            message: run.question,
            page_context,
            chat_options: run.chat_options,
        })
        .await
    }

    pub fn cancel_stream(&self, run_id: &str) -> Result<()> {
        self.cancellations.insert(run_id.to_string(), true);
        let _ = self.emit_event(
            run_id,
            "runtime",
            "cancelRequested",
            json!({ "runId": run_id }),
            json!({ "runId": run_id }),
        );
        Ok(())
    }

    pub async fn resume_incomplete_runs(&self) {
        if let Ok(runs) = storage::list_recoverable_runs() {
            for run in runs {
                if self.supervisors.contains_key(&run.id) {
                    continue;
                }
                if let Ok(messages) = storage::list_thread_messages(&run.thread_id) {
                    if let Some(assistant_message) = messages.into_iter().find(|item| {
                        item.run_id.as_deref() == Some(run.id.as_str()) && item.role == "assistant"
                    }) {
                        let supervisor = Arc::new(Mutex::new(RunSupervisorState::from_storage(
                            run.clone(),
                            assistant_message.clone(),
                            storage::list_agent_steps(&run.id).unwrap_or_default(),
                            storage::list_tool_call_records(&run.id).unwrap_or_default(),
                        )));
                        if let Ok(state) = supervisor.lock() {
                            self.realtime.store_ai_run_snapshot(state.snapshot());
                        }
                        self.supervisors.insert(run.id.clone(), supervisor);

                        let engine = self.clone();
                        tokio::spawn(async move {
                            let _ = engine
                                .execute_run(run.id.clone(), assistant_message.id.clone())
                                .await;
                        });
                    }
                }
            }
        }
    }

    pub async fn invoke_codex_tool(
        &self,
        run_id: &str,
        tool_name: &str,
        args: Value,
    ) -> Result<Value> {
        self.tools.invoke_codex_tool(run_id, tool_name, args).await
    }
}

impl RunStreamEngine {
    async fn execute_run(&self, run_id: String, assistant_message_id: String) -> Result<()> {
        let mut run = storage::get_agent_run(&run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
        let page_context = serde_json::from_value::<PageContextSnapshotDto>(run.page_context.clone())
            .map_err(|error| {
                AppError::InvalidPayload(format!("Decode stored page context failed: {error}"))
            })?;
        let assistant_message = storage::get_chat_message(&assistant_message_id)?
            .ok_or_else(|| {
                AppError::Other(format!(
                    "Unknown assistant message id: {assistant_message_id}"
                ))
            })?;

        self.ensure_supervisor(
            run.clone(),
            assistant_message,
            storage::list_agent_steps(&run.id).unwrap_or_default(),
            storage::list_tool_call_records(&run.id).unwrap_or_default(),
        )?;

        if self.is_canceled(&run_id) {
            return self.finish_run_canceled(&run_id, None).await;
        }

        run.status = AgentRunStatus::Running;
        run.error.clear();
        run.updated_at = unix_timestamp_ms() as i64;
        storage::upsert_agent_run(&run)?;
        self.replace_run(run.clone())?;
        self.emit_event(
            &run.id,
            "runtime",
            "runUpdated",
            json!({ "runId": run.id }),
            json!({ "run": run }),
        )?;

        let profile = match self.resolve_codex_profile(run.chat_options.provider_id.as_deref()) {
            Ok(profile) => profile,
            Err(error) => return self.finish_run_failed(&run_id, None, error).await,
        };

        let mut step = storage::new_agent_step(run.id.clone(), 1, "codexCli", "Codex CLI");
        step.status = AgentStepStatus::Running;
        step.input = json!({
            "providerId": profile.id,
            "model": if run.chat_options.model.trim().is_empty() {
                profile.default_model.clone()
            } else {
                run.chat_options.model.clone()
            },
            "reasoningEffort": run.chat_options.reasoning_effort.clone(),
        });
        storage::upsert_agent_step(&step)?;
        self.refresh_activity_from_storage(&run.id)?;

        let prompt = self.build_codex_prompt(&run, &page_context).await?;
        let request = CodexCliRequest {
            run_id: run.id.clone(),
            prompt,
            workdir: current_workspace_dir(),
            model: run.chat_options.model.clone(),
            reasoning_effort: run.chat_options.reasoning_effort.clone(),
            timeout_ms: profile.timeout_ms.max(600_000),
        };

        log::info!("[ai-run-stream] run={} provider={} status=start", run.id, profile.id);

        let engine = self.clone();
        let callback_run_id = run.id.clone();
        let cancel_run_id = callback_run_id.clone();
        let cancellations = self.cancellations.clone();
        let callback_error = Arc::new(Mutex::new(None::<String>));
        let callback_error_ref = callback_error.clone();
        let result = run_codex_cli(
            request,
            move || cancellations.get(&cancel_run_id).is_some_and(|entry| *entry.value()),
            move |event| {
                if let Err(error) = engine.handle_codex_stream_event(&callback_run_id, event) {
                    if let Ok(mut guard) = callback_error_ref.lock() {
                        *guard = Some(error.to_string());
                    }
                }
            },
        )
        .await;

        match result {
            Ok(outcome) => {
                self.complete_codex_step(&step.id, &outcome)?;
                self.refresh_activity_from_storage(&run.id)?;

                if let Some(message) = callback_error.lock().ok().and_then(|guard| guard.clone()) {
                    let error =
                        AppError::Other(format!("Process Codex stream event failed: {message}"));
                    let _ = self.provider_router.mark_profile_failure(&profile.id, &error.to_string());
                    return self
                        .finish_run_failed(&run.id, Some(outcome.assistant_text), error)
                        .await;
                }

                match outcome.state {
                    CodexCliCompletionState::Completed => {
                        self.provider_router.mark_profile_success(&profile.id)?;
                        self.finish_run_success(&run.id, Some(outcome.assistant_text)).await
                    }
                    CodexCliCompletionState::Canceled => {
                        let _ =
                            self.provider_router.mark_profile_failure(&profile.id, "Codex run canceled");
                        self.finish_run_canceled(&run.id, Some(outcome.assistant_text)).await
                    }
                    CodexCliCompletionState::TimedOut | CodexCliCompletionState::Failed => {
                        let error = AppError::Other(
                            outcome
                                .error
                                .unwrap_or_else(|| "Codex CLI failed".to_string()),
                        );
                        let _ = self.provider_router.mark_profile_failure(&profile.id, &error.to_string());
                        self.finish_run_failed(&run.id, Some(outcome.assistant_text), error)
                            .await
                    }
                }
            }
            Err(error) => {
                self.fail_codex_step(&step.id, &error)?;
                self.refresh_activity_from_storage(&run.id)?;
                let _ = self.provider_router.mark_profile_failure(&profile.id, &error.to_string());
                self.finish_run_failed(&run.id, None, error).await
            }
        }
    }

    fn handle_codex_stream_event(&self, run_id: &str, event: CodexCliStreamEvent) -> Result<()> {
        if event.kind == "textDelta" {
            let delta = event.normalized["delta"]
                .as_str()
                .map(ToOwned::to_owned)
                .unwrap_or_default();
            if !delta.is_empty() {
                self.append_assistant_delta(run_id, &delta, event.raw, event.normalized)?;
                return Ok(());
            }
        }

        self.emit_event(run_id, &event.source, &event.kind, event.raw, event.normalized)?;
        if matches!(
            event.kind.as_str(),
            "toolCallStart" | "toolCallFinish" | "toolOutput" | "toolOutputDelta"
        ) {
            self.refresh_activity_from_storage(run_id)?;
        }
        Ok(())
    }

    fn complete_codex_step(&self, step_id: &str, result: &CodexCliResult) -> Result<()> {
        if let Some(mut step) = storage::get_agent_step(step_id)? {
            step.status = match result.state {
                CodexCliCompletionState::Completed => AgentStepStatus::Succeeded,
                CodexCliCompletionState::Canceled => AgentStepStatus::Canceled,
                CodexCliCompletionState::TimedOut | CodexCliCompletionState::Failed => {
                    AgentStepStatus::Failed
                }
            };
            step.detail = match result.state {
                CodexCliCompletionState::Completed => "Codex CLI completed".to_string(),
                CodexCliCompletionState::Canceled => "Codex CLI canceled".to_string(),
                CodexCliCompletionState::TimedOut => "Codex CLI timed out".to_string(),
                CodexCliCompletionState::Failed => result
                    .error
                    .clone()
                    .unwrap_or_else(|| "Codex CLI failed".to_string()),
            };
            step.output = json!({
                "exitCode": result.exit_code,
                "stderr": result.stderr,
                "state": format!("{:?}", result.state),
                "error": result.error,
            });
            step.updated_at = unix_timestamp_ms() as i64;
            step.finished_at = Some(step.updated_at);
            storage::upsert_agent_step(&step)?;
        }
        Ok(())
    }

    fn fail_codex_step(&self, step_id: &str, error: &AppError) -> Result<()> {
        if let Some(mut step) = storage::get_agent_step(step_id)? {
            step.status = AgentStepStatus::Failed;
            step.detail = error.to_string();
            step.output = json!({ "error": error.to_string() });
            step.updated_at = unix_timestamp_ms() as i64;
            step.finished_at = Some(step.updated_at);
            storage::upsert_agent_step(&step)?;
        }
        Ok(())
    }
}

impl RunStreamEngine {
    fn append_assistant_delta(
        &self,
        run_id: &str,
        delta: &str,
        raw: Value,
        normalized: Value,
    ) -> Result<()> {
        let now = unix_timestamp_ms() as i64;
        let (event, snapshot, maybe_message, maybe_run) = {
            let supervisor = self
                .supervisors
                .get(run_id)
                .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
            let mut state = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?;

            state.assistant_message.status = "running".to_string();
            state.assistant_message.content.push_str(delta);
            state.pending_chars += delta.chars().count();
            state.run.answer = state.assistant_message.content.clone();
            state.run.updated_at = now;

            let event = state.push_event("assistant", "textDelta", raw, normalized);
            let should_flush = state.pending_chars >= MESSAGE_FLUSH_CHAR_THRESHOLD
                || state.last_flush_at.elapsed() >= MESSAGE_FLUSH_INTERVAL;
            let maybe_message = should_flush.then(|| {
                state.pending_chars = 0;
                state.last_flush_at = Instant::now();
                state.assistant_message.clone()
            });
            let maybe_run = should_flush.then(|| state.run.clone());
            let snapshot = state.snapshot();
            (event, snapshot, maybe_message, maybe_run)
        };

        self.realtime.store_ai_run_snapshot(snapshot);
        self.realtime.broadcast_ai_run_stream_event(event);

        if let Some(message) = maybe_message {
            storage::upsert_chat_message(&message)?;
        }
        if let Some(run) = maybe_run {
            storage::upsert_agent_run(&run)?;
        }
        Ok(())
    }

    fn emit_event(
        &self,
        run_id: &str,
        source: &str,
        kind: &str,
        raw: Value,
        normalized: Value,
    ) -> Result<()> {
        let (event, snapshot) = {
            let supervisor = self
                .supervisors
                .get(run_id)
                .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
            let mut state = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?;
            let event = state.push_event(source, kind, raw, normalized);
            let snapshot = state.snapshot();
            (event, snapshot)
        };

        self.realtime.store_ai_run_snapshot(snapshot);
        self.realtime.broadcast_ai_run_stream_event(event);
        Ok(())
    }

    fn refresh_activity_from_storage(&self, run_id: &str) -> Result<()> {
        let steps = storage::list_agent_steps(run_id)?;
        let tool_calls = storage::list_tool_call_records(run_id)?;

        let mut pending_events = Vec::new();
        let snapshot = {
            let supervisor = self
                .supervisors
                .get(run_id)
                .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
            let mut state = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?;

            for step in &steps {
                let changed = state
                    .steps
                    .iter()
                    .find(|item| item.id == step.id)
                    .map_or(true, |previous| step_changed(previous, step));
                if changed {
                    pending_events.push(state.push_event(
                        "storage",
                        "stepUpdated",
                        json!({ "stepId": step.id }),
                        json!({ "step": step }),
                    ));
                }
            }

            for tool_call in &tool_calls {
                let changed = state
                    .tool_calls
                    .iter()
                    .find(|item| item.id == tool_call.id)
                    .map_or(true, |previous| tool_call_changed(previous, tool_call));
                if changed {
                    pending_events.push(state.push_event(
                        "storage",
                        "toolCallUpdated",
                        json!({ "toolCallId": tool_call.id }),
                        json!({ "toolCall": tool_call }),
                    ));
                }
            }

            state.steps = steps;
            state.tool_calls = tool_calls;
            state.snapshot()
        };

        self.realtime.store_ai_run_snapshot(snapshot);
        for event in pending_events {
            self.realtime.broadcast_ai_run_stream_event(event);
        }
        Ok(())
    }

    fn replace_run(&self, run: AgentRunDto) -> Result<()> {
        let snapshot = {
            let supervisor = self
                .supervisors
                .get(&run.id)
                .ok_or_else(|| AppError::Other(format!("Unknown run id: {}", run.id)))?;
            let mut state = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?;
            state.run = run;
            state.snapshot()
        };
        self.realtime.store_ai_run_snapshot(snapshot);
        Ok(())
    }

    fn replace_assistant_message(&self, message: ChatMessageDto) -> Result<()> {
        let run_id = message
            .run_id
            .clone()
            .ok_or_else(|| AppError::Other("Assistant message is missing run id".to_string()))?;
        let snapshot = {
            let supervisor = self
                .supervisors
                .get(&run_id)
                .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
            let mut state = supervisor
                .lock()
                .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?;
            state.assistant_message = message;
            state.snapshot()
        };
        self.realtime.store_ai_run_snapshot(snapshot);
        Ok(())
    }

    fn ensure_supervisor(
        &self,
        run: AgentRunDto,
        assistant_message: ChatMessageDto,
        steps: Vec<AgentStepDto>,
        tool_calls: Vec<ToolCallRecordDto>,
    ) -> Result<()> {
        if self.supervisors.contains_key(&run.id) {
            return Ok(());
        }
        let supervisor = Arc::new(Mutex::new(RunSupervisorState::from_storage(
            run.clone(),
            assistant_message,
            steps,
            tool_calls,
        )));
        let snapshot = supervisor
            .lock()
            .map_err(|_| AppError::Other("Lock run supervisor failed".to_string()))?
            .snapshot();
        self.supervisors.insert(run.id.clone(), supervisor);
        self.realtime.store_ai_run_snapshot(snapshot);
        Ok(())
    }

    fn snapshot_from_storage(&self, run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
        let run = match storage::get_agent_run(run_id)? {
            Some(run) => run,
            None => return Ok(None),
        };
        let assistant_message = storage::list_thread_messages(&run.thread_id)?
            .into_iter()
            .find(|item| item.run_id.as_deref() == Some(run_id) && item.role == "assistant")
            .ok_or_else(|| AppError::Other(format!("Missing assistant message for run {run_id}")))?;
        Ok(Some(AiRunSnapshotDto {
            run,
            assistant_message,
            steps: storage::list_agent_steps(run_id)?,
            tool_calls: storage::list_tool_call_records(run_id)?,
            last_seq: 0,
            buffered_events: Vec::new(),
        }))
    }
}

impl RunStreamEngine {
    async fn finish_run_success(&self, run_id: &str, final_answer: Option<String>) -> Result<()> {
        let mut run = storage::get_agent_run(run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
        let mut assistant_message = storage::list_thread_messages(&run.thread_id)?
            .into_iter()
            .find(|item| item.run_id.as_deref() == Some(run_id) && item.role == "assistant")
            .ok_or_else(|| AppError::Other(format!("Missing assistant message for run {run_id}")))?;

        let content = final_answer.unwrap_or_else(|| assistant_message.content.clone());
        assistant_message.content = content.clone();
        assistant_message.status = "done".to_string();
        run.answer = content;
        run.status = AgentRunStatus::Succeeded;
        run.error.clear();
        run.updated_at = unix_timestamp_ms() as i64;

        storage::upsert_chat_message(&assistant_message)?;
        storage::upsert_agent_run(&run)?;
        self.replace_assistant_message(assistant_message.clone())?;
        self.replace_run(run.clone())?;
        self.emit_event(
            run_id,
            "runtime",
            "messageUpdated",
            json!({ "messageId": assistant_message.id }),
            json!({ "message": assistant_message }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "runUpdated",
            json!({ "runId": run.id }),
            json!({ "run": run }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "completed",
            json!({ "runId": run_id }),
            json!({ "status": "succeeded" }),
        )?;
        self.cancellations.remove(run_id);
        Ok(())
    }

    async fn finish_run_failed(
        &self,
        run_id: &str,
        partial_answer: Option<String>,
        error: AppError,
    ) -> Result<()> {
        let mut run = storage::get_agent_run(run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
        let mut assistant_message = storage::list_thread_messages(&run.thread_id)?
            .into_iter()
            .find(|item| item.run_id.as_deref() == Some(run_id) && item.role == "assistant")
            .ok_or_else(|| AppError::Other(format!("Missing assistant message for run {run_id}")))?;

        let partial = partial_answer.unwrap_or_else(|| assistant_message.content.clone());
        assistant_message.content = if partial.trim().is_empty() {
            error.to_string()
        } else {
            partial.clone()
        };
        assistant_message.status = "error".to_string();
        run.answer = partial;
        run.status = AgentRunStatus::Failed;
        run.error = error.to_string();
        run.updated_at = unix_timestamp_ms() as i64;

        storage::upsert_chat_message(&assistant_message)?;
        storage::upsert_agent_run(&run)?;
        self.replace_assistant_message(assistant_message.clone())?;
        self.replace_run(run.clone())?;
        self.emit_event(
            run_id,
            "runtime",
            "messageUpdated",
            json!({ "messageId": assistant_message.id }),
            json!({ "message": assistant_message }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "runUpdated",
            json!({ "runId": run.id }),
            json!({ "run": run }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "failed",
            json!({ "runId": run_id }),
            json!({ "status": "failed", "error": error.to_string() }),
        )?;
        self.cancellations.remove(run_id);
        Err(error)
    }

    async fn finish_run_canceled(
        &self,
        run_id: &str,
        partial_answer: Option<String>,
    ) -> Result<()> {
        let mut run = storage::get_agent_run(run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
        let mut assistant_message = storage::list_thread_messages(&run.thread_id)?
            .into_iter()
            .find(|item| item.run_id.as_deref() == Some(run_id) && item.role == "assistant")
            .ok_or_else(|| AppError::Other(format!("Missing assistant message for run {run_id}")))?;

        let partial = partial_answer.unwrap_or_else(|| assistant_message.content.clone());
        assistant_message.content = if partial.trim().is_empty() {
            "Run canceled.".to_string()
        } else {
            partial.clone()
        };
        assistant_message.status = "canceled".to_string();
        run.answer = partial;
        run.status = AgentRunStatus::Canceled;
        run.error.clear();
        run.updated_at = unix_timestamp_ms() as i64;

        storage::upsert_chat_message(&assistant_message)?;
        storage::upsert_agent_run(&run)?;
        self.replace_assistant_message(assistant_message.clone())?;
        self.replace_run(run.clone())?;
        self.emit_event(
            run_id,
            "runtime",
            "messageUpdated",
            json!({ "messageId": assistant_message.id }),
            json!({ "message": assistant_message }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "runUpdated",
            json!({ "runId": run.id }),
            json!({ "run": run }),
        )?;
        self.emit_event(
            run_id,
            "runtime",
            "canceled",
            json!({ "runId": run_id }),
            json!({ "status": "canceled" }),
        )?;
        self.cancellations.remove(run_id);
        Ok(())
    }

    fn resolve_codex_profile(&self, requested_profile_id: Option<&str>) -> Result<ProviderProfileDto> {
        if let Some(profile_id) = requested_profile_id {
            let profile = self
                .provider_router
                .get_profile(profile_id)?
                .ok_or_else(|| AppError::Other(format!("Unknown AI provider profile: {profile_id}")))?;
            if !profile.enabled {
                return Err(AppError::Other(format!(
                    "AI provider `{}` is disabled",
                    profile.name
                )));
            }
            if profile.kind != ProviderKind::Codex {
                return Err(AppError::Other(
                    "AI assistant v2 currently supports the Codex provider only".to_string(),
                ));
            }
            return Ok(profile);
        }

        self.provider_router
            .list_profiles()?
            .into_iter()
            .find(|profile| profile.enabled && profile.kind == ProviderKind::Codex)
            .ok_or_else(|| AppError::Other("No enabled Codex provider is configured".to_string()))
    }

    fn is_canceled(&self, run_id: &str) -> bool {
        self.cancellations
            .get(run_id)
            .is_some_and(|entry| *entry.value())
    }

    fn resolve_thread(&self, thread_id: Option<&str>, message: &str) -> Result<ChatThreadDto> {
        if let Some(thread_id) = thread_id {
            if let Some(thread) = storage::get_chat_thread(thread_id)? {
                return Ok(thread);
            }
        }
        let title = message.trim().chars().take(48).collect::<String>();
        Ok(storage::new_chat_thread(if title.is_empty() {
            "New Thread".to_string()
        } else {
            title
        }))
    }

    async fn build_codex_prompt(
        &self,
        run: &AgentRunDto,
        page_context: &PageContextSnapshotDto,
    ) -> Result<String> {
        let history = storage::list_thread_messages(&run.thread_id)?
            .into_iter()
            .rev()
            .take(12)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .map(|message| format!("[{}]\n{}", message.role, message.content))
            .collect::<Vec<_>>()
            .join("\n\n");
        let knowledge_hits = self
            .knowledge_service
            .search(&run.question, 6)
            .await
            .unwrap_or_default();
        let knowledge_context = if knowledge_hits.is_empty() {
            "No indexed knowledge hit matched this request.".to_string()
        } else {
            knowledge_hits
                .iter()
                .map(|hit| {
                    format!(
                        "- source={} title={} snippet={} citation={}",
                        hit.source_id,
                        hit.title,
                        hit.snippet,
                        hit.citation
                    )
                })
                .collect::<Vec<_>>()
                .join("\n")
        };
        let tool_catalog = AgentTools::definitions()
            .into_iter()
            .map(|tool| format!("- {}: {}", tool.name, tool.description))
            .collect::<Vec<_>>()
            .join("\n");

        Ok(format!(
            "You are Codex running inside the MShellX desktop application.\n\
             Prefer Chinese unless the user explicitly asks for another language.\n\
             You may freely inspect and edit the local workspace with your native Codex abilities.\n\
             For MShellX-specific capabilities, use the provided MCP tools instead of inventing APIs.\n\
             Available MCP tools:\n{tool_catalog}\n\
             Rules:\n\
             - Remote execution and remote file operations must target an explicit sessionId or connectionId.\n\
             - Use knowledge.search when the injected knowledge summary is not enough.\n\
             - Preserve source ids or titles when summarizing indexed knowledge.\n\
             - The local workspace is the current MShellX project root.\n\n\
             <page_context>\n{}\n</page_context>\n\n\
             <knowledge_summary>\n{}\n</knowledge_summary>\n\n\
             <conversation_history>\n{}\n</conversation_history>\n\n\
             <current_request>\n{}\n</current_request>",
            serde_json::to_string_pretty(page_context).unwrap_or_else(|_| "{}".to_string()),
            knowledge_context,
            history,
            run.question
        ))
    }
}

#[derive(Debug)]
struct RunSupervisorState {
    run: AgentRunDto,
    assistant_message: ChatMessageDto,
    steps: Vec<AgentStepDto>,
    tool_calls: Vec<ToolCallRecordDto>,
    last_seq: u64,
    buffered_events: VecDeque<AiRunEventDto>,
    pending_chars: usize,
    last_flush_at: Instant,
}

impl RunSupervisorState {
    fn new(run: AgentRunDto, assistant_message: ChatMessageDto) -> Self {
        Self::from_storage(run, assistant_message, Vec::new(), Vec::new())
    }

    fn from_storage(
        run: AgentRunDto,
        assistant_message: ChatMessageDto,
        steps: Vec<AgentStepDto>,
        tool_calls: Vec<ToolCallRecordDto>,
    ) -> Self {
        Self {
            run,
            assistant_message,
            steps,
            tool_calls,
            last_seq: 0,
            buffered_events: VecDeque::new(),
            pending_chars: 0,
            last_flush_at: Instant::now(),
        }
    }

    fn push_event(
        &mut self,
        source: impl Into<String>,
        kind: impl Into<String>,
        raw: Value,
        normalized: Value,
    ) -> AiRunEventDto {
        self.last_seq += 1;
        let event = AiRunEventDto {
            run_id: self.run.id.clone(),
            seq: self.last_seq,
            ts: unix_timestamp_ms() as i64,
            source: source.into(),
            kind: kind.into(),
            raw,
            normalized,
        };
        self.buffered_events.push_back(event.clone());
        while self.buffered_events.len() > RUN_EVENT_RING_LIMIT {
            self.buffered_events.pop_front();
        }
        event
    }

    fn snapshot(&self) -> AiRunSnapshotDto {
        AiRunSnapshotDto {
            run: self.run.clone(),
            assistant_message: self.assistant_message.clone(),
            steps: self.steps.clone(),
            tool_calls: self.tool_calls.clone(),
            last_seq: self.last_seq,
            buffered_events: self.buffered_events.iter().cloned().collect(),
        }
    }
}

fn current_workspace_dir() -> String {
    std::env::current_dir()
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_else(|_| ".".to_string())
}

fn step_changed(previous: &AgentStepDto, next: &AgentStepDto) -> bool {
    previous.detail != next.detail
        || previous.updated_at != next.updated_at
        || previous.finished_at != next.finished_at
        || previous.input != next.input
        || previous.output != next.output
        || format!("{:?}", previous.status) != format!("{:?}", next.status)
}

fn tool_call_changed(previous: &ToolCallRecordDto, next: &ToolCallRecordDto) -> bool {
    previous.status != next.status
        || previous.updated_at != next.updated_at
        || previous.input != next.input
        || previous.output != next.output
}
