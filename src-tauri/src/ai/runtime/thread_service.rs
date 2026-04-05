use serde_json::json;

use crate::ai::models::{
    AgentRunStatus, AiRunSnapshotDto, AiStreamRetryRequestDto, AiStreamSessionDto,
    AiStreamStartRequestDto, AiStreamStartResultDto, ChatMessageDto, ChatRequest, ThreadDetailDto,
};
use crate::ai::repo::{chat_repo, run_repo};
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
        let thread = chat_repo::ensure_thread(request.thread_id.as_deref(), &request.message)?;
        chat_repo::upsert_thread(&thread)?;

        let run = run_repo::new_run(
            thread.id.clone(),
            request.message.clone(),
            request.page_context.clone(),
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
            context: json!(request.page_context.clone()),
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

        let run_id = run.id.clone();
        Ok((
            ChatRequest {
                run_id: run_id.clone(),
                thread_id: Some(thread.id.clone()),
                message: request.message,
                page_context: run.page_context.clone(),
                provider_id: request.provider_id,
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

    pub fn build_retry_request(
        &self,
        request: AiStreamRetryRequestDto,
    ) -> Result<AiStreamStartRequestDto> {
        let run = run_repo::get_run(&request.run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown AI run `{}`", request.run_id)))?;
        Ok(AiStreamStartRequestDto {
            thread_id: Some(run.thread_id),
            message: run.question,
            page_context: run.page_context,
            provider_id: run.provider_snapshot.provider_id,
            model: run.provider_snapshot.model_snapshot,
            reasoning_effort: run.provider_snapshot.reasoning_snapshot,
            task_hint: run.task_hint,
        })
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

fn assistant_message_for_run(run_id: &str, thread_id: &str) -> Result<Option<ChatMessageDto>> {
    let messages = chat_repo::list_messages(thread_id)?;
    Ok(messages
        .into_iter()
        .find(|message| message.run_id.as_deref() == Some(run_id) && message.role == "assistant"))
}
