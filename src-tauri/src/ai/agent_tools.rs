use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use dashmap::DashMap;
use serde_json::{json, Value};

use crate::application::{
    ConnectionsApplicationService, RemoteExecApplicationService,
    RemoteFileSystemApplicationService, RuntimeSessionsApplicationService,
    SchedulerApplicationService,
};
use crate::errors::{AppError, Result};
use crate::services::scheduler::SchedulerTaskDefinition;
use crate::services::scripts;
use crate::utils::generate_id;

use super::execution_policy_service::{ExecutionPolicyService, LocalExecutionRequest};
use super::knowledge_service::KnowledgeService;
use super::storage;
use super::types::{AgentRunDto, AgentStepDto, AgentStepStatus, PageContextSnapshotDto};
use super::worker::{run_local_exec_worker, LocalExecWorkerRequest};

#[derive(Debug, Clone)]
pub struct AgentToolDefinition {
    pub name: &'static str,
    pub description: &'static str,
    pub input_schema: Value,
}

#[derive(Clone)]
pub struct AgentTools {
    knowledge_service: KnowledgeService,
    execution_policy: ExecutionPolicyService,
    connections: ConnectionsApplicationService,
    runtime_sessions: RuntimeSessionsApplicationService,
    remote_exec: RemoteExecApplicationService,
    remote_fs: RemoteFileSystemApplicationService,
    scheduler: SchedulerApplicationService,
    cancellations: Arc<DashMap<String, bool>>,
    local_exec_running: Arc<AtomicUsize>,
}

impl AgentTools {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        knowledge_service: KnowledgeService,
        execution_policy: ExecutionPolicyService,
        connections: ConnectionsApplicationService,
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_exec: RemoteExecApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
        scheduler: SchedulerApplicationService,
        cancellations: Arc<DashMap<String, bool>>,
        local_exec_running: Arc<AtomicUsize>,
    ) -> Self {
        Self {
            knowledge_service,
            execution_policy,
            connections,
            runtime_sessions,
            remote_exec,
            remote_fs,
            scheduler,
            cancellations,
            local_exec_running,
        }
    }

    pub fn definitions() -> Vec<AgentToolDefinition> {
        vec![
            AgentToolDefinition {
                name: "knowledge.search",
                description: "Search indexed MShellX knowledge and return traceable citations.",
                input_schema: json!({
                    "type": "object",
                    "properties": {
                        "query": { "type": "string" },
                        "limit": { "type": "integer", "minimum": 1, "maximum": 16 }
                    }
                }),
            },
            AgentToolDefinition {
                name: "connections.list",
                description: "List saved MShellX connections and profiles.",
                input_schema: json!({ "type": "object", "properties": {} }),
            },
            AgentToolDefinition {
                name: "scripts.list",
                description: "List saved MShellX scripts that can be referenced or scheduled.",
                input_schema: json!({ "type": "object", "properties": {} }),
            },
            AgentToolDefinition {
                name: "sessions.list",
                description: "List active runtime sessions that can be targeted for remote operations.",
                input_schema: json!({ "type": "object", "properties": {} }),
            },
            AgentToolDefinition {
                name: "local.exec",
                description: "Execute a vetted local shell command inside the current workspace policy.",
                input_schema: json!({
                    "type": "object",
                    "required": ["command"],
                    "properties": {
                        "command": { "type": "string" },
                        "workdir": { "type": "string" },
                        "timeoutMs": { "type": "integer", "minimum": 1000 },
                        "env": {
                            "type": "object",
                            "additionalProperties": { "type": "string" }
                        }
                    }
                }),
            },
            AgentToolDefinition {
                name: "remote.exec",
                description: "Execute a command on a specific remote session or connection.",
                input_schema: json!({
                    "type": "object",
                    "required": ["command"],
                    "properties": {
                        "command": { "type": "string" },
                        "sessionId": { "type": "string" },
                        "connectionId": { "type": "string" }
                    }
                }),
            },
            AgentToolDefinition {
                name: "remote.fs.list",
                description: "List a remote directory on a specific session or connection.",
                input_schema: json!({
                    "type": "object",
                    "required": ["path"],
                    "properties": {
                        "path": { "type": "string" },
                        "sessionId": { "type": "string" },
                        "connectionId": { "type": "string" }
                    }
                }),
            },
            AgentToolDefinition {
                name: "remote.fs.read",
                description: "Read a remote text file on a specific session or connection.",
                input_schema: json!({
                    "type": "object",
                    "required": ["path"],
                    "properties": {
                        "path": { "type": "string" },
                        "sessionId": { "type": "string" },
                        "connectionId": { "type": "string" }
                    }
                }),
            },
            AgentToolDefinition {
                name: "remote.fs.write",
                description: "Write a remote text file on a specific session or connection.",
                input_schema: json!({
                    "type": "object",
                    "required": ["path", "content"],
                    "properties": {
                        "path": { "type": "string" },
                        "content": { "type": "string" },
                        "sessionId": { "type": "string" },
                        "connectionId": { "type": "string" }
                    }
                }),
            },
            AgentToolDefinition {
                name: "scheduler.list",
                description: "List scheduler tasks managed by MShellX.",
                input_schema: json!({ "type": "object", "properties": {} }),
            },
            AgentToolDefinition {
                name: "scheduler.run",
                description: "Trigger a scheduler task immediately.",
                input_schema: json!({
                    "type": "object",
                    "required": ["taskId"],
                    "properties": { "taskId": { "type": "string" } }
                }),
            },
            AgentToolDefinition {
                name: "scheduler.upsert",
                description: "Create or update a scheduler task definition.",
                input_schema: json!({
                    "type": "object",
                    "properties": {
                        "task": { "type": "object" }
                    }
                }),
            },
            AgentToolDefinition {
                name: "scheduler.remove",
                description: "Remove a scheduler task.",
                input_schema: json!({
                    "type": "object",
                    "required": ["taskId"],
                    "properties": { "taskId": { "type": "string" } }
                }),
            },
        ]
    }

    pub async fn invoke_planned_tool(
        &self,
        run: &AgentRunDto,
        step: &AgentStepDto,
        tool_name: &str,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        self.invoke_inner(run, step, tool_name, args, page_context).await
    }

    pub async fn invoke_codex_tool(
        &self,
        run_id: &str,
        tool_name: &str,
        args: Value,
    ) -> Result<Value> {
        let run = storage::get_agent_run(run_id)?
            .ok_or_else(|| AppError::Other(format!("Unknown run id: {run_id}")))?;
        let page_context = serde_json::from_value::<PageContextSnapshotDto>(run.page_context.clone())
            .map_err(|error| {
                AppError::InvalidPayload(format!("Decode stored page context failed: {error}"))
            })?;
        let mut step = storage::new_agent_step(
            run.id.clone(),
            storage::list_agent_steps(&run.id)?.len() as i64 + 1,
            "mcpTool",
            tool_name,
        );
        step.status = AgentStepStatus::Running;
        step.input = args.clone();
        storage::upsert_agent_step(&step)?;

        let result = self.invoke_inner(&run, &step, tool_name, args, &page_context).await;
        let now = crate::utils::unix_timestamp_ms() as i64;
        match &result {
            Ok(output) => {
                step.status = AgentStepStatus::Succeeded;
                step.detail = format!("MCP tool `{tool_name}` completed");
                step.output = output.clone();
            }
            Err(error) => {
                step.status = AgentStepStatus::Failed;
                step.detail = error.to_string();
                step.output = json!({ "error": error.to_string() });
            }
        }
        step.updated_at = now;
        step.finished_at = Some(now);
        storage::upsert_agent_step(&step)?;
        result
    }

    async fn invoke_inner(
        &self,
        run: &AgentRunDto,
        step: &AgentStepDto,
        tool_name: &str,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        let mut record = storage::new_tool_call_record(
            run.id.clone(),
            step.id.clone(),
            tool_name.to_string(),
            args.clone(),
        );
        storage::upsert_tool_call_record(&record)?;

        let result = match tool_name {
            "knowledge.search" => {
                let query = args["query"]
                    .as_str()
                    .filter(|value| !value.trim().is_empty())
                    .unwrap_or(&run.question);
                let limit = args["limit"].as_u64().unwrap_or(8).clamp(1, 16) as usize;
                Ok(serde_json::to_value(
                    self.knowledge_service.search(query, limit).await?,
                )?)
            }
            "connections.list" => Ok(serde_json::to_value(self.connections.list_profiles()?)?),
            "scripts.list" => Ok(serde_json::to_value(scripts::list_scripts()?)?),
            "sessions.list" => Ok(serde_json::to_value(self.runtime_sessions.list())?),
            "scheduler.list" => Ok(serde_json::to_value(self.scheduler.list_tasks())?),
            "scheduler.run" => {
                let task_id = require_string_arg(&args, "taskId")?;
                self.scheduler.run_now(&task_id).await?;
                Ok(json!({ "status": "started", "taskId": task_id }))
            }
            "scheduler.upsert" => self.execute_scheduler_upsert_tool(args).await,
            "scheduler.remove" => self.execute_scheduler_remove_tool(args).await,
            "local.exec" => self.execute_local_tool(&run.id, args).await,
            "remote.exec" => self.execute_remote_exec_tool(args, page_context).await,
            "remote.fs.list" => self.execute_remote_list_tool(args, page_context).await,
            "remote.fs.read" => self.execute_remote_read_tool(args, page_context).await,
            "remote.fs.write" => self.execute_remote_write_tool(args, page_context).await,
            other => Err(AppError::Other(format!("Unsupported AI tool `{other}`"))),
        };

        match result {
            Ok(output) => {
                record.status = "succeeded".to_string();
                record.output = output.clone();
                record.updated_at = crate::utils::unix_timestamp_ms() as i64;
                storage::upsert_tool_call_record(&record)?;
                Ok(output)
            }
            Err(error) => {
                record.status = "failed".to_string();
                record.output = json!({ "error": error.to_string() });
                record.updated_at = crate::utils::unix_timestamp_ms() as i64;
                storage::upsert_tool_call_record(&record)?;
                Err(error)
            }
        }
    }

    async fn execute_local_tool(&self, run_id: &str, args: Value) -> Result<Value> {
        let current_dir = std::env::current_dir().map_err(|error| {
            AppError::Other(format!("Resolve current working directory failed: {error}"))
        })?;
        let env = parse_env_arg(&args["env"]);
        let validated = self.execution_policy.validate_local_request(LocalExecutionRequest {
            command: require_string_arg(&args, "command")?,
            workdir: args["workdir"]
                .as_str()
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| current_dir.to_string_lossy().to_string()),
            env,
            timeout_ms: args["timeoutMs"].as_u64(),
        })?;
        let active_before = self.local_exec_running.fetch_add(1, Ordering::SeqCst);
        if active_before >= validated.max_parallelism as usize {
            self.local_exec_running.fetch_sub(1, Ordering::SeqCst);
            return Err(AppError::Other(format!(
                "Local agent execution concurrency limit reached ({})",
                validated.max_parallelism
            )));
        }
        let _slot_guard = LocalExecSlotGuard {
            counter: self.local_exec_running.clone(),
        };

        let request = LocalExecWorkerRequest {
            command: validated.command,
            workdir: validated.workdir,
            env: validated.env,
            timeout_ms: validated.timeout_ms,
            max_output_bytes: validated.max_output_bytes,
        };

        let cancellation_map = self.cancellations.clone();
        let run_id_for_cancel = run_id.to_string();
        let result = tokio::task::spawn_blocking(move || {
            run_local_exec_worker(
                &request,
                move || {
                    cancellation_map
                        .get(&run_id_for_cancel)
                        .is_some_and(|entry| *entry.value())
                },
                |_| {},
            )
        })
        .await
        .map_err(|error| AppError::Other(format!("Join local exec worker failed: {error}")))??;

        Ok(json!({
            "stdout": result.stdout,
            "stderr": result.stderr,
            "combined": result.combined,
            "exitCode": result.exit_code,
            "timedOut": result.timed_out,
            "truncated": result.truncated,
            "canceled": result.canceled,
        }))
    }

    async fn execute_scheduler_upsert_tool(&self, args: Value) -> Result<Value> {
        let task = parse_scheduler_task_arg(&args)?;
        self.scheduler.upsert_task(task.clone()).await?;
        Ok(json!({
            "status": "upserted",
            "task": task,
        }))
    }

    async fn execute_scheduler_remove_tool(&self, args: Value) -> Result<Value> {
        let task_id = require_string_arg(&args, "taskId")?;
        self.scheduler.remove_task(&task_id).await?;
        Ok(json!({
            "status": "removed",
            "taskId": task_id,
        }))
    }

    async fn execute_remote_exec_tool(
        &self,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        let command = require_string_arg(&args, "command")?;
        let session = self.resolve_remote_target(&args, page_context).await?;
        let result = self.remote_exec.run(&session.session_id, &command).await?;
        if session.ephemeral {
            let _ = self.runtime_sessions.close(&session.session_id).await;
        }
        Ok(serde_json::to_value(result)?)
    }

    async fn execute_remote_list_tool(
        &self,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        let path = require_string_arg(&args, "path")?;
        let session = self.resolve_remote_target(&args, page_context).await?;
        let result = self.remote_fs.list_dir(&session.session_id, &path).await?;
        if session.ephemeral {
            let _ = self.runtime_sessions.close(&session.session_id).await;
        }
        Ok(serde_json::to_value(result)?)
    }

    async fn execute_remote_read_tool(
        &self,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        let path = require_string_arg(&args, "path")?;
        let session = self.resolve_remote_target(&args, page_context).await?;
        let result = self.remote_fs.read_file(&session.session_id, &path).await?;
        if session.ephemeral {
            let _ = self.runtime_sessions.close(&session.session_id).await;
        }
        Ok(json!({ "path": path, "content": result.content, "size": result.size }))
    }

    async fn execute_remote_write_tool(
        &self,
        args: Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<Value> {
        let path = require_string_arg(&args, "path")?;
        let content = require_string_arg(&args, "content")?;
        let session = self.resolve_remote_target(&args, page_context).await?;
        self.remote_fs
            .write_file(&session.session_id, &path, &content)
            .await?;
        if session.ephemeral {
            let _ = self.runtime_sessions.close(&session.session_id).await;
        }
        Ok(json!({ "path": path, "bytes": content.len() }))
    }

    async fn resolve_remote_target(
        &self,
        args: &Value,
        page_context: &PageContextSnapshotDto,
    ) -> Result<ResolvedRemoteTarget> {
        let session_id = args["sessionId"]
            .as_str()
            .map(ToOwned::to_owned)
            .or_else(|| page_context.active_session_id.clone());
        let connection_id = args["connectionId"].as_str().map(ToOwned::to_owned);
        self.execution_policy
            .validate_remote_target(session_id.as_deref(), connection_id.as_deref())?;

        if let Some(session_id) = session_id {
            return Ok(ResolvedRemoteTarget {
                session_id,
                ephemeral: false,
            });
        }

        let connection_id = connection_id
            .ok_or_else(|| AppError::InvalidArgumentRequired("connectionId"))?;
        let descriptor = self.runtime_sessions.open_connection(&connection_id).await?;
        Ok(ResolvedRemoteTarget {
            session_id: descriptor.session_id,
            ephemeral: true,
        })
    }
}

#[derive(Debug, Clone)]
struct ResolvedRemoteTarget {
    session_id: String,
    ephemeral: bool,
}

#[derive(Debug)]
struct LocalExecSlotGuard {
    counter: Arc<AtomicUsize>,
}

impl Drop for LocalExecSlotGuard {
    fn drop(&mut self) {
        self.counter.fetch_sub(1, Ordering::SeqCst);
    }
}

fn require_string_arg(args: &Value, name: &str) -> Result<String> {
    args[name]
        .as_str()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::InvalidArgumentRequired(name))
}

fn parse_env_arg(value: &Value) -> BTreeMap<String, String> {
    value
        .as_object()
        .map(|items| {
            items
                .iter()
                .filter_map(|(key, value)| {
                    value
                        .as_str()
                        .map(|text| (key.to_ascii_uppercase(), text.to_string()))
                })
                .collect::<BTreeMap<_, _>>()
        })
        .unwrap_or_default()
}

fn parse_scheduler_task_arg(args: &Value) -> Result<SchedulerTaskDefinition> {
    let mut value = args.get("task").cloned().unwrap_or_else(|| args.clone());
    let now = crate::utils::unix_timestamp_ms() as i64;
    let object = value.as_object_mut().ok_or_else(|| {
        AppError::InvalidPayload("scheduler task args must be a JSON object".to_string())
    })?;

    let missing_task_id = object
        .get("id")
        .and_then(Value::as_str)
        .map(|value| value.trim().is_empty())
        .unwrap_or(true);
    if missing_task_id {
        object.insert("id".to_string(), Value::String(generate_id()));
    }
    if !object.contains_key("createdAt") {
        object.insert("createdAt".to_string(), json!(now));
    }
    object.insert("updatedAt".to_string(), json!(now));

    if let Some(steps) = object.get_mut("steps").and_then(Value::as_array_mut) {
        for step in steps {
            if let Some(step_object) = step.as_object_mut() {
                let missing_step_id = step_object
                    .get("id")
                    .and_then(Value::as_str)
                    .map(|value| value.trim().is_empty())
                    .unwrap_or(true);
                if missing_step_id {
                    step_object.insert("id".to_string(), Value::String(generate_id()));
                }
            }
        }
    }

    serde_json::from_value::<SchedulerTaskDefinition>(value).map_err(|error| {
        AppError::InvalidPayload(format!("Decode scheduler task args failed: {error}"))
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::parse_scheduler_task_arg;

    #[test]
    fn scheduler_task_args_fill_missing_ids() {
        let task = parse_scheduler_task_arg(&json!({
            "name": "Nightly Sync",
            "connectionId": "conn-1",
            "schedule": {
                "kind": "hours",
                "every": 1,
                "hour": 0,
                "minute": 0
            },
            "maxRetries": 2,
            "retryDelaySeconds": 30,
            "enabled": true,
            "steps": [
                {
                    "scriptId": "script-1",
                    "condition": "always"
                }
            ]
        }))
        .expect("task should parse");

        assert!(!task.id.trim().is_empty());
        assert_eq!(task.steps.len(), 1);
        assert!(!task.steps[0].id.trim().is_empty());
        assert!(task.created_at > 0);
        assert!(task.updated_at > 0);
    }
}
