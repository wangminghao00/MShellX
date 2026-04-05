use std::collections::HashMap;
use std::sync::Arc;

use serde_json::Value;
use tokio::sync::Semaphore;

use crate::ai::models::{PageContextSnapshotDto, ToolSchema};
use crate::application::{
    RemoteExecApplicationService, RemoteFileSystemApplicationService,
    RuntimeSessionsApplicationService,
};
use crate::errors::{AppError, Result};

use super::policy::AgentPolicy;
use super::tools::{FileTool, ShellTool, SshTool, Tool, ToolContext};

#[derive(Clone)]
pub struct ToolExecutor {
    tools: HashMap<String, Arc<dyn Tool>>,
}

impl ToolExecutor {
    pub fn new(
        runtime_sessions: RuntimeSessionsApplicationService,
        remote_exec: RemoteExecApplicationService,
        remote_fs: RemoteFileSystemApplicationService,
    ) -> Result<Self> {
        let policy = AgentPolicy::new()?;
        let semaphore = Arc::new(Semaphore::new(policy.max_parallelism()));
        let mut tools: HashMap<String, Arc<dyn Tool>> = HashMap::new();
        tools.insert(
            "shell".to_string(),
            Arc::new(ShellTool::new(policy.clone(), semaphore)),
        );
        tools.insert(
            "ssh".to_string(),
            Arc::new(SshTool::new(runtime_sessions.clone(), remote_exec)),
        );
        tools.insert(
            "file".to_string(),
            Arc::new(FileTool::new(policy, runtime_sessions, remote_fs)),
        );
        Ok(Self { tools })
    }

    pub fn definitions(&self) -> Vec<ToolSchema> {
        let mut items = self
            .tools
            .values()
            .map(|tool| tool.schema())
            .collect::<Vec<_>>();
        items.sort_by(|left, right| left.name.cmp(&right.name));
        items
    }

    pub async fn execute(
        &self,
        run_id: &str,
        page_context: &PageContextSnapshotDto,
        tool_name: &str,
        input: Value,
    ) -> Result<Value> {
        let tool = self
            .tools
            .get(tool_name)
            .ok_or_else(|| AppError::Other(format!("Unsupported AI tool `{tool_name}`")))?;
        tool.execute(
            ToolContext {
                run_id: run_id.to_string(),
                page_context: page_context.clone(),
            },
            input,
        )
        .await
    }
}
