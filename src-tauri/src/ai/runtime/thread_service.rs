use serde_json::json;

use crate::ai::models::{
    AgentRunStatus, AiRunSnapshotDto, AiStreamSessionDto, AiStreamStartRequestDto,
    AiStreamStartResultDto, ChatMessageDto, ChatRequest, PageSwitchedDto, ThreadDetailDto,
};
use crate::ai::repo::{chat_repo, run_event_repo, run_repo};
use crate::errors::{AppError, Result};

use super::RunRegistry;

#[derive(Clone, Default)]
pub struct ThreadService;

impl ThreadService {
    pub fn list_threads(&self) -> Result<Vec<crate::ai::models::ChatThreadDto>> {
        chat_repo::list_threads()
    }

    pub fn thread_detail(&self, thread_id: &str) -> Result<Option<ThreadDetailDto>> {
        chat_repo::get_thread_detail(thread_id)
    }

    pub fn get_stream_detail(
        &self,
        run_id: &str,
        runs: &RunRegistry,
    ) -> Result<Option<AiRunSnapshotDto>> {
        let mut snapshot = run_repo::get_snapshot(run_id)?;
        if let Some(snapshot) = snapshot.as_mut() {
            snapshot.last_seq = snapshot.last_seq.max(runs.last_seq(run_id));
        }
        Ok(snapshot)
    }

    pub fn begin_run(
        &self,
        request: AiStreamStartRequestDto,
    ) -> Result<(ChatRequest, AiStreamStartResultDto)> {
        if !request.create_new_thread
            && request
                .thread_id
                .as_deref()
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .is_none()
        {
            return Err(AppError::Other(
                "AI stream start requires thread_id unless create_new_thread=true".to_string(),
            ));
        }
        let normalized_page_context = normalize_page_context(request.page_context.clone());

        let thread = chat_repo::ensure_thread(
            if request.create_new_thread {
                None
            } else {
                request.thread_id.as_deref()
            },
            &request.message,
        )?;
        chat_repo::upsert_thread(&thread)?;

        let previous_run = run_repo::list_runs(&thread.id)?.into_iter().next();
        let run = run_repo::new_run(
            thread.id.clone(),
            request.message.clone(),
            normalized_page_context.clone(),
            request.task_hint,
        );
        run_repo::upsert_run(&run)?;

        let now = crate::utils::unix_timestamp_ms() as i64;
        let user_message = ChatMessageDto {
            id: crate::utils::generate_id(),
            thread_id: thread.id.clone(),
            run_id: Some(run.id.clone()),
            role: "user".to_string(),
            content: request.message.clone(),
            status: "done".to_string(),
            context: json!(normalized_page_context.clone()),
            created_at: now,
        };
        let assistant_message = ChatMessageDto {
            id: crate::utils::generate_id(),
            thread_id: thread.id.clone(),
            run_id: Some(run.id.clone()),
            role: "assistant".to_string(),
            content: String::new(),
            status: "running".to_string(),
            context: json!({}),
            created_at: now,
        };
        chat_repo::upsert_message(&user_message)?;
        chat_repo::upsert_message(&assistant_message)?;
        chat_repo::touch_thread(&thread.id, Some(&thread.title))?;
        let mut page_switched = None;
        if let Some(previous) = previous_run {
            if page_context_changed(&previous.page_context, &run.page_context) {
                let event = PageSwitchedDto {
                    from_page_id: previous.page_context.page_id,
                    from_page_path: previous.page_context.page_path,
                    to_page_id: run.page_context.page_id.clone(),
                    to_page_path: run.page_context.page_path.clone(),
                };
                page_switched = Some(event.clone());
                let _ = run_event_repo::append_run_event(
                    &run.id,
                    0,
                    "page_switched",
                    "页面已切换",
                    &format!("{} -> {}", event.from_page_path, event.to_page_path),
                    &serde_json::to_value(event).unwrap_or_else(|_| json!({})),
                );
            }
        }

        let run_id = run.id.clone();
        Ok((
            ChatRequest {
                run_id: run_id.clone(),
                thread_id: Some(thread.id.clone()),
                message: request.message,
                page_context: run.page_context.clone(),
                page_switched,
                provider_id: request.provider_id,
                provider_mode: request.provider_mode,
                model: request.model,
                reasoning_effort: request.reasoning_effort,
                task_hint: run.task_hint,
            },
            AiStreamStartResultDto {
                thread,
                run,
                user_message,
                assistant_message,
                stream_session: AiStreamSessionDto {
                    run_id: run_id.clone(),
                    slot_id: "ai-run-stream".to_string(),
                    session_id: run_id,
                    last_seq: 0,
                },
            },
        ))
    }

    pub fn mark_run_finished(
        &self,
        run_id: &str,
        status: AgentRunStatus,
        answer: &str,
        error: &str,
        assistant_status: &str,
    ) -> Result<()> {
        let Some(mut run) = run_repo::get_run(run_id)? else {
            return Ok(());
        };
        run.status = status;
        run.answer = answer.to_string();
        run.error = error.to_string();
        run.updated_at = crate::utils::unix_timestamp_ms() as i64;
        run_repo::upsert_run(&run)?;

        if let Some(mut assistant) = assistant_message_for_run(run_id, &run.thread_id)? {
            assistant.content = answer.to_string();
            assistant.status = assistant_status.to_string();
            chat_repo::upsert_message(&assistant)?;
        }
        chat_repo::touch_thread(&run.thread_id, None)?;
        Ok(())
    }

    pub fn mark_restart_interrupted_runs(&self) -> Result<()> {
        let runs = crate::db::query_list(
            "SELECT run_id FROM ai_agent_runs WHERE status IN ('pending', 'running')",
            [],
            |row| row.get::<_, String>(0),
        )?;
        for run_id in runs {
            self.mark_run_finished(
                &run_id,
                AgentRunStatus::Failed,
                "",
                "Interrupted by previous shutdown",
                "error",
            )?;
        }
        Ok(())
    }
}

fn normalize_page_context(
    mut page_context: crate::ai::models::PageContextSnapshotDto,
) -> crate::ai::models::PageContextSnapshotDto {
    let page_path = page_context.page_path.trim();
    if page_path.is_empty() {
        page_context.page_path = "/".to_string();
    }
    let page_id = page_context.page_id.trim();
    if page_id.is_empty() {
        page_context.page_id = page_context
            .page_path
            .trim()
            .trim_start_matches('/')
            .to_string();
        if page_context.page_id.is_empty() {
            page_context.page_id = "home".to_string();
        }
    }
    if page_context.page_title.trim().is_empty() {
        page_context.page_title = "MShellX".to_string();
    }
    if page_context.summary.trim().is_empty() {
        page_context.summary = format!(
            "Current page: {} ({})",
            page_context.page_title.trim(),
            page_context.page_path.trim()
        );
    }
    page_context
}

fn assistant_message_for_run(run_id: &str, thread_id: &str) -> Result<Option<ChatMessageDto>> {
    let messages = chat_repo::list_messages(thread_id)?;
    Ok(messages
        .into_iter()
        .find(|message| message.run_id.as_deref() == Some(run_id) && message.role == "assistant"))
}

fn page_context_changed(
    previous: &crate::ai::models::PageContextSnapshotDto,
    current: &crate::ai::models::PageContextSnapshotDto,
) -> bool {
    previous.page_id != current.page_id
        || previous.page_path != current.page_path
        || previous.context_version != current.context_version
}
