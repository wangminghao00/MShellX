use rusqlite::params;
use serde_json::{json, Value};

use crate::ai::models::{
    AgentRunDto, AgentRunStatus, AgentStepDto, AgentStepStatus, AiRunSnapshotDto, ChatTaskHint,
    PageContextSnapshotDto, ProviderKind, ProviderSnapshotDto, ToolCallRecordDto,
};
use crate::db;
use crate::errors::{AppError, Result};
use crate::utils::{generate_id, unix_timestamp_ms};

use super::{bool_to_int, int_to_bool, value_from_str, value_to_string};

pub fn list_runs(thread_id: &str) -> Result<Vec<AgentRunDto>> {
    db::query_list(
        "SELECT run_id, thread_id, status, question, answer, error, page_context_json,
                provider_id, provider_kind, model_snapshot, reasoning_snapshot, task_hint,
                runtime_metadata_json, codex_session_id, session_resumed, workspace_root,
                mcp_bridge_state, created_at, updated_at
         FROM ai_agent_runs
         WHERE thread_id = ?1
         ORDER BY created_at DESC",
        params![thread_id],
        map_run,
    )
}

pub fn get_run(run_id: &str) -> Result<Option<AgentRunDto>> {
    db::query_optional(
        "SELECT run_id, thread_id, status, question, answer, error, page_context_json,
                provider_id, provider_kind, model_snapshot, reasoning_snapshot, task_hint,
                runtime_metadata_json, codex_session_id, session_resumed, workspace_root,
                mcp_bridge_state, created_at, updated_at
         FROM ai_agent_runs
         WHERE run_id = ?1",
        params![run_id],
        map_run,
    )
}

pub fn upsert_run(run: &AgentRunDto) -> Result<()> {
    let codex_session_id = runtime_string(&run.runtime_metadata, "codexSessionId");
    let session_resumed = runtime_bool(&run.runtime_metadata, "sessionResumed");
    let workspace_root = runtime_string(&run.runtime_metadata, "workspaceRoot");
    let mcp_bridge_state = runtime_string(&run.runtime_metadata, "mcpBridgeState");
    db::execute(
        "INSERT INTO ai_agent_runs (
           run_id, thread_id, status, question, answer, error, page_context_json,
           provider_id, provider_kind, model_snapshot, reasoning_snapshot, task_hint,
           runtime_metadata_json, codex_session_id, session_resumed, workspace_root,
           mcp_bridge_state, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
         ON CONFLICT(run_id) DO UPDATE SET
           thread_id = excluded.thread_id,
           status = excluded.status,
           question = excluded.question,
           answer = excluded.answer,
           error = excluded.error,
           page_context_json = excluded.page_context_json,
           provider_id = excluded.provider_id,
           provider_kind = excluded.provider_kind,
           model_snapshot = excluded.model_snapshot,
           reasoning_snapshot = excluded.reasoning_snapshot,
           task_hint = excluded.task_hint,
           runtime_metadata_json = excluded.runtime_metadata_json,
           codex_session_id = excluded.codex_session_id,
           session_resumed = excluded.session_resumed,
           workspace_root = excluded.workspace_root,
           mcp_bridge_state = excluded.mcp_bridge_state,
           updated_at = excluded.updated_at",
        params![
            run.id,
            run.thread_id,
            run_status_to_db(run.status),
            run.question,
            run.answer,
            run.error,
            serde_json::to_string(&run.page_context).map_err(|error| {
                AppError::Serialization(format!("Encode run page_context JSON failed: {error}"))
            })?,
            run.provider_snapshot.provider_id,
            run.provider_snapshot.provider_kind.map(provider_kind_to_db),
            run.provider_snapshot.model_snapshot,
            run.provider_snapshot.reasoning_snapshot,
            task_hint_to_db(run.task_hint),
            value_to_string(&run.runtime_metadata, "agent_run.runtime_metadata")?,
            empty_as_null(&codex_session_id),
            bool_to_int(session_resumed),
            workspace_root,
            mcp_bridge_state,
            run.created_at,
            run.updated_at,
        ],
    )?;
    Ok(())
}

pub fn new_run(
    thread_id: String,
    question: String,
    page_context: PageContextSnapshotDto,
    task_hint: ChatTaskHint,
) -> AgentRunDto {
    let now = unix_timestamp_ms() as i64;
    AgentRunDto {
        id: generate_id(),
        thread_id,
        status: AgentRunStatus::Pending,
        question,
        answer: String::new(),
        error: String::new(),
        page_context,
        provider_snapshot: ProviderSnapshotDto::default(),
        runtime_metadata: json!({}),
        task_hint,
        created_at: now,
        updated_at: now,
    }
}

pub fn list_steps(run_id: &str) -> Result<Vec<AgentStepDto>> {
    db::query_list(
        "SELECT step_id, run_id, step_order, step_type, title, status, detail,
                input_json, output_json, started_at, updated_at, finished_at
         FROM ai_agent_steps
         WHERE run_id = ?1
         ORDER BY step_order ASC, started_at ASC",
        params![run_id],
        map_step,
    )
}

pub fn upsert_step(step: &AgentStepDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_agent_steps (
           step_id, run_id, step_order, step_type, title, status, detail,
           input_json, output_json, started_at, updated_at, finished_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(step_id) DO UPDATE SET
           run_id = excluded.run_id,
           step_order = excluded.step_order,
           step_type = excluded.step_type,
           title = excluded.title,
           status = excluded.status,
           detail = excluded.detail,
           input_json = excluded.input_json,
           output_json = excluded.output_json,
           started_at = excluded.started_at,
           updated_at = excluded.updated_at,
           finished_at = excluded.finished_at",
        params![
            step.id,
            step.run_id,
            step.step_order,
            step.step_type,
            step.title,
            step_status_to_db(step.status),
            step.detail,
            value_to_string(&step.input, "agent_step.input")?,
            value_to_string(&step.output, "agent_step.output")?,
            step.started_at,
            step.updated_at,
            step.finished_at,
        ],
    )?;
    Ok(())
}

pub fn new_step(run_id: String, step_order: i64, step_type: &str, title: &str) -> AgentStepDto {
    let now = unix_timestamp_ms() as i64;
    AgentStepDto {
        id: generate_id(),
        run_id,
        step_order,
        step_type: step_type.to_string(),
        title: title.to_string(),
        status: AgentStepStatus::Pending,
        detail: String::new(),
        input: json!({}),
        output: json!({}),
        started_at: now,
        updated_at: now,
        finished_at: None,
    }
}

pub fn list_tool_calls(run_id: &str) -> Result<Vec<ToolCallRecordDto>> {
    db::query_list(
        "SELECT record_id, run_id, step_id, tool_name, status, input_json, output_json,
                created_at, updated_at
         FROM ai_tool_call_records
         WHERE run_id = ?1
         ORDER BY created_at ASC, record_id ASC",
        params![run_id],
        map_tool_call,
    )
}

pub fn upsert_tool_call(record: &ToolCallRecordDto) -> Result<()> {
    db::execute(
        "INSERT INTO ai_tool_call_records (
           record_id, run_id, step_id, tool_name, status, input_json, output_json, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(record_id) DO UPDATE SET
           run_id = excluded.run_id,
           step_id = excluded.step_id,
           tool_name = excluded.tool_name,
           status = excluded.status,
           input_json = excluded.input_json,
           output_json = excluded.output_json,
           updated_at = excluded.updated_at",
        params![
            record.id,
            record.run_id,
            record.step_id,
            record.tool_name,
            record.status,
            value_to_string(&record.input, "tool_call.input")?,
            value_to_string(&record.output, "tool_call.output")?,
            record.created_at,
            record.updated_at,
        ],
    )?;
    Ok(())
}

pub fn new_tool_call(
    run_id: String,
    step_id: String,
    tool_name: String,
    input: Value,
) -> ToolCallRecordDto {
    let now = unix_timestamp_ms() as i64;
    ToolCallRecordDto {
        id: generate_id(),
        run_id,
        step_id,
        tool_name,
        status: "running".to_string(),
        input,
        output: json!({}),
        created_at: now,
        updated_at: now,
    }
}

pub fn get_snapshot(run_id: &str) -> Result<Option<AiRunSnapshotDto>> {
    let Some(run) = get_run(run_id)? else {
        return Ok(None);
    };
    let last_seq = runtime_u64(&run.runtime_metadata, "lastSeq");
    let assistant_message = crate::ai::repo::chat_repo::list_messages(&run.thread_id)?
        .into_iter()
        .find(|message| message.run_id.as_deref() == Some(run_id) && message.role == "assistant")
        .ok_or_else(|| {
            AppError::Database(format!("Missing assistant message for run `{run_id}`"))
        })?;
    Ok(Some(AiRunSnapshotDto {
        run,
        assistant_message,
        steps: list_steps(run_id)?,
        tool_calls: list_tool_calls(run_id)?,
        events: super::run_event_repo::list_run_events(run_id)?,
        last_seq,
    }))
}

fn map_run(row: &rusqlite::Row<'_>) -> rusqlite::Result<AgentRunDto> {
    let page_context = serde_json::from_str(&row.get::<_, String>(6)?).map_err(|error| {
        rusqlite::Error::ToSqlConversionFailure(Box::new(AppError::Serialization(format!(
            "Decode ai_agent_runs.page_context_json failed: {error}"
        ))))
    })?;
    let provider_kind = row
        .get::<_, Option<String>>(8)?
        .map(|value| provider_kind_from_db(&value))
        .transpose()
        .map_err(to_sql_error)?;
    let runtime_metadata = enrich_runtime_metadata(
        value_from_str(
            &row.get::<_, String>(12)?,
            "ai_agent_runs.runtime_metadata_json",
        )
        .map_err(to_sql_error)?,
        row.get::<_, Option<String>>(13)?,
        int_to_bool(row.get::<_, i64>(14)?),
        row.get::<_, String>(15)?,
        row.get::<_, String>(16)?,
    );
    Ok(AgentRunDto {
        id: row.get(0)?,
        thread_id: row.get(1)?,
        status: run_status_from_db(&row.get::<_, String>(2)?).map_err(to_sql_error)?,
        question: row.get(3)?,
        answer: row.get(4)?,
        error: row.get(5)?,
        page_context,
        provider_snapshot: ProviderSnapshotDto {
            provider_id: row.get(7)?,
            provider_kind,
            model_snapshot: row.get(9)?,
            reasoning_snapshot: row.get(10)?,
        },
        runtime_metadata,
        task_hint: task_hint_from_db(&row.get::<_, String>(11)?).map_err(to_sql_error)?,
        created_at: row.get(17)?,
        updated_at: row.get(18)?,
    })
}

fn map_step(row: &rusqlite::Row<'_>) -> rusqlite::Result<AgentStepDto> {
    Ok(AgentStepDto {
        id: row.get(0)?,
        run_id: row.get(1)?,
        step_order: row.get(2)?,
        step_type: row.get(3)?,
        title: row.get(4)?,
        status: step_status_from_db(&row.get::<_, String>(5)?).map_err(to_sql_error)?,
        detail: row.get(6)?,
        input: value_from_str(&row.get::<_, String>(7)?, "ai_agent_steps.input_json")
            .map_err(to_sql_error)?,
        output: value_from_str(&row.get::<_, String>(8)?, "ai_agent_steps.output_json")
            .map_err(to_sql_error)?,
        started_at: row.get(9)?,
        updated_at: row.get(10)?,
        finished_at: row.get(11)?,
    })
}

fn map_tool_call(row: &rusqlite::Row<'_>) -> rusqlite::Result<ToolCallRecordDto> {
    Ok(ToolCallRecordDto {
        id: row.get(0)?,
        run_id: row.get(1)?,
        step_id: row.get(2)?,
        tool_name: row.get(3)?,
        status: row.get(4)?,
        input: value_from_str(&row.get::<_, String>(5)?, "ai_tool_call_records.input_json")
            .map_err(to_sql_error)?,
        output: value_from_str(
            &row.get::<_, String>(6)?,
            "ai_tool_call_records.output_json",
        )
        .map_err(to_sql_error)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn enrich_runtime_metadata(
    mut runtime_metadata: Value,
    codex_session_id: Option<String>,
    session_resumed: bool,
    workspace_root: String,
    mcp_bridge_state: String,
) -> Value {
    if !runtime_metadata.is_object() {
        runtime_metadata = json!({});
    }
    if let Some(session_id) = codex_session_id.filter(|value| !value.trim().is_empty()) {
        runtime_metadata["codexSessionId"] = json!(session_id);
    }
    if session_resumed {
        runtime_metadata["sessionResumed"] = json!(true);
    }
    if !workspace_root.trim().is_empty() {
        runtime_metadata["workspaceRoot"] = json!(workspace_root);
    }
    if !mcp_bridge_state.trim().is_empty() {
        runtime_metadata["mcpBridgeState"] = json!(mcp_bridge_state);
    }
    runtime_metadata
}

fn runtime_string(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default()
        .to_string()
}

fn runtime_bool(value: &Value, key: &str) -> bool {
    value.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn runtime_u64(value: &Value, key: &str) -> u64 {
    value.get(key).and_then(Value::as_u64).unwrap_or(0)
}

fn empty_as_null(value: &str) -> Option<String> {
    (!value.trim().is_empty()).then(|| value.to_string())
}

fn run_status_to_db(status: AgentRunStatus) -> &'static str {
    match status {
        AgentRunStatus::Pending => "pending",
        AgentRunStatus::Running => "running",
        AgentRunStatus::Succeeded => "succeeded",
        AgentRunStatus::Failed => "failed",
        AgentRunStatus::Canceled => "canceled",
    }
}

fn run_status_from_db(value: &str) -> Result<AgentRunStatus> {
    match value {
        "pending" => Ok(AgentRunStatus::Pending),
        "running" => Ok(AgentRunStatus::Running),
        "succeeded" => Ok(AgentRunStatus::Succeeded),
        "failed" => Ok(AgentRunStatus::Failed),
        "canceled" => Ok(AgentRunStatus::Canceled),
        other => Err(AppError::Database(format!(
            "Unsupported run status `{other}`"
        ))),
    }
}

fn step_status_to_db(status: AgentStepStatus) -> &'static str {
    match status {
        AgentStepStatus::Pending => "pending",
        AgentStepStatus::Running => "running",
        AgentStepStatus::Succeeded => "succeeded",
        AgentStepStatus::Failed => "failed",
        AgentStepStatus::Canceled => "canceled",
    }
}

fn step_status_from_db(value: &str) -> Result<AgentStepStatus> {
    match value {
        "pending" => Ok(AgentStepStatus::Pending),
        "running" => Ok(AgentStepStatus::Running),
        "succeeded" => Ok(AgentStepStatus::Succeeded),
        "failed" => Ok(AgentStepStatus::Failed),
        "canceled" => Ok(AgentStepStatus::Canceled),
        other => Err(AppError::Database(format!(
            "Unsupported step status `{other}`"
        ))),
    }
}

fn task_hint_to_db(hint: ChatTaskHint) -> &'static str {
    match hint {
        ChatTaskHint::Code => "code",
        ChatTaskHint::General => "general",
    }
}

fn task_hint_from_db(value: &str) -> Result<ChatTaskHint> {
    match value {
        "code" => Ok(ChatTaskHint::Code),
        "general" => Ok(ChatTaskHint::General),
        other => Err(AppError::Database(format!(
            "Unsupported task hint `{other}`"
        ))),
    }
}

fn provider_kind_to_db(kind: ProviderKind) -> &'static str {
    match kind {
        ProviderKind::Codex => "codex",
        ProviderKind::ClaudeCode => "claudeCode",
        ProviderKind::Local => "local",
    }
}

fn provider_kind_from_db(value: &str) -> Result<ProviderKind> {
    match value {
        "codex" => Ok(ProviderKind::Codex),
        "claudeCode" => Ok(ProviderKind::ClaudeCode),
        "local" => Ok(ProviderKind::Local),
        other => Err(AppError::Database(format!(
            "Unsupported provider kind `{other}`"
        ))),
    }
}

fn to_sql_error(error: AppError) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(error))
}
