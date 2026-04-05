use std::ffi::OsString;

use rmcp::{
    handler::server::{router::tool::ToolRouter, wrapper::Parameters},
    model::{CallToolResult, Content, ServerCapabilities, ServerInfo},
    tool, tool_handler, tool_router,
    transport::stdio,
    ErrorData as McpError, ServerHandler, ServiceExt,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::bootstrap::DaemonContext;
use crate::errors::AppError;

#[derive(Clone)]
struct MshellxMcpServer {
    runtime_sessions: crate::application::RuntimeSessionsApplicationService,
    remote_exec: crate::application::RemoteExecApplicationService,
    remote_fs: crate::application::RemoteFileSystemApplicationService,
    tool_router: ToolRouter<Self>,
}

impl MshellxMcpServer {
    fn new(context: &DaemonContext) -> Self {
        Self {
            runtime_sessions: context.runtime_sessions().clone(),
            remote_exec: context.remote_exec().clone(),
            remote_fs: context.remote_fs().clone(),
            tool_router: Self::tool_router(),
        }
    }
}

#[tool_router(router = tool_router)]
impl MshellxMcpServer {
    #[tool(
        name = "mshellx_ssh",
        description = "Run a remote shell command against an explicit session_id or connection_id."
    )]
    async fn mshellx_ssh(
        &self,
        Parameters(params): Parameters<SshToolRequest>,
    ) -> std::result::Result<CallToolResult, McpError> {
        let target = resolve_target(
            &self.runtime_sessions,
            params.session_id,
            params.connection_id,
        )
        .await
        .map_err(to_invalid_params)?;
        let result = self
            .remote_exec
            .run(&target.session_id, &params.command)
            .await
            .map_err(to_internal_error);
        if target.ephemeral {
            let _ = self.runtime_sessions.close(&target.session_id).await;
        }
        Ok(CallToolResult::success(vec![Content::text(to_json_text(
            &result?,
        ))]))
    }

    #[tool(
        name = "mshellx_file",
        description = "Read or write remote files. Local workspace files are intentionally not exposed here."
    )]
    async fn mshellx_file(
        &self,
        Parameters(params): Parameters<FileToolRequest>,
    ) -> std::result::Result<CallToolResult, McpError> {
        let target = resolve_target(
            &self.runtime_sessions,
            params.session_id.clone(),
            params.connection_id.clone(),
        )
        .await
        .map_err(to_invalid_params)?;
        let result = execute_remote_file(&self.remote_fs, &target.session_id, params)
            .await
            .map_err(to_internal_error);
        if target.ephemeral {
            let _ = self.runtime_sessions.close(&target.session_id).await;
        }
        Ok(CallToolResult::success(vec![Content::text(to_json_text(
            &result?,
        ))]))
    }

    #[tool(
        name = "mshellx_session_lookup",
        description = "List or inspect runtime sessions so Codex can choose an explicit remote target."
    )]
    async fn mshellx_session_lookup(
        &self,
        Parameters(params): Parameters<SessionLookupRequest>,
    ) -> std::result::Result<CallToolResult, McpError> {
        let sessions = self
            .runtime_sessions
            .list()
            .into_iter()
            .filter(|descriptor| {
                params
                    .session_id
                    .as_deref()
                    .is_none_or(|value| descriptor.session_id == value)
                    && params
                        .connection_id
                        .as_deref()
                        .is_none_or(|value| descriptor.connection_id.as_deref() == Some(value))
            })
            .collect::<Vec<_>>();
        Ok(CallToolResult::success(vec![Content::text(to_json_text(
            &sessions,
        ))]))
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for MshellxMcpServer {
    fn get_info(&self) -> ServerInfo {
        ServerInfo {
            instructions: Some(
                "MShellX MCP bridge exposing remote SSH and remote file capabilities for Codex."
                    .into(),
            ),
            capabilities: ServerCapabilities::builder().enable_tools().build(),
            ..Default::default()
        }
    }
}

pub fn maybe_run_stdio_bridge_from_args() -> Option<i32> {
    let mut args = std::env::args_os();
    let _ = args.next();
    match args.next().as_deref() {
        Some(value) if value == OsString::from("ai-mcp-stdio") => {}
        _ => return None,
    }

    let runtime = match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(error) => {
            eprintln!("Start AI MCP runtime failed: {error}");
            return Some(1);
        }
    };

    Some(runtime.block_on(async {
        match run_stdio_bridge().await {
            Ok(()) => 0,
            Err(error) => {
                eprintln!("Run AI MCP stdio bridge failed: {error}");
                1
            }
        }
    }))
}

async fn run_stdio_bridge() -> crate::errors::Result<()> {
    let context = DaemonContext::new()?;
    log::info!("[ai-mcp] starting stdio bridge");
    let service = MshellxMcpServer::new(&context)
        .serve(stdio())
        .await
        .map_err(|error| AppError::Other(format!("Start AI MCP stdio bridge failed: {error}")))?;
    service
        .waiting()
        .await
        .map_err(|error| AppError::Other(format!("AI MCP stdio bridge stopped: {error}")))?;
    Ok(())
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
struct SshToolRequest {
    command: String,
    session_id: Option<String>,
    connection_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
struct FileToolRequest {
    action: String,
    path: String,
    content: Option<String>,
    session_id: Option<String>,
    connection_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
struct SessionLookupRequest {
    session_id: Option<String>,
    connection_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteTarget {
    session_id: String,
    ephemeral: bool,
}

async fn resolve_target(
    runtime_sessions: &crate::application::RuntimeSessionsApplicationService,
    session_id: Option<String>,
    connection_id: Option<String>,
) -> crate::errors::Result<RemoteTarget> {
    if let Some(session_id) = session_id.filter(|value| !value.trim().is_empty()) {
        runtime_sessions.get(&session_id)?;
        return Ok(RemoteTarget {
            session_id,
            ephemeral: false,
        });
    }

    let Some(connection_id) = connection_id.filter(|value| !value.trim().is_empty()) else {
        return Err(AppError::Other(
            "Remote tools require an explicit session_id or connection_id".to_string(),
        ));
    };
    let descriptor = runtime_sessions.open_connection(&connection_id).await?;
    Ok(RemoteTarget {
        session_id: descriptor.session_id,
        ephemeral: true,
    })
}

async fn execute_remote_file(
    remote_fs: &crate::application::RemoteFileSystemApplicationService,
    session_id: &str,
    request: FileToolRequest,
) -> crate::errors::Result<serde_json::Value> {
    match request.action.as_str() {
        "read" => {
            let file = remote_fs.read_file(session_id, &request.path).await?;
            Ok(serde_json::json!({
                "action": "read",
                "path": request.path,
                "content": file.content,
                "size": file.size,
            }))
        }
        "write" => {
            let content = request.content.unwrap_or_default();
            remote_fs
                .write_file(session_id, &request.path, &content)
                .await?;
            Ok(serde_json::json!({
                "action": "write",
                "path": request.path,
                "bytes": content.len(),
            }))
        }
        "stat" => {
            let stat = remote_fs.stat(session_id, &request.path).await?;
            serde_json::to_value(stat).map_err(|error| {
                AppError::Serialization(format!("Encode remote stat failed: {error}"))
            })
        }
        "listDir" => {
            let entries = remote_fs.list_dir(session_id, &request.path).await?;
            serde_json::to_value(entries).map_err(|error| {
                AppError::Serialization(format!("Encode remote dir list failed: {error}"))
            })
        }
        "createDir" => {
            remote_fs.create_dir(session_id, &request.path).await?;
            Ok(serde_json::json!({
                "action": "createDir",
                "path": request.path,
            }))
        }
        "deleteFile" => {
            remote_fs.delete(session_id, &request.path, false).await?;
            Ok(serde_json::json!({
                "action": "deleteFile",
                "path": request.path,
            }))
        }
        "deleteDir" => {
            remote_fs.delete(session_id, &request.path, true).await?;
            Ok(serde_json::json!({
                "action": "deleteDir",
                "path": request.path,
            }))
        }
        other => Err(AppError::Other(format!(
            "Unsupported remote file action `{other}`"
        ))),
    }
}

fn to_json_text<T: Serialize>(value: &T) -> String {
    serde_json::to_string_pretty(value).unwrap_or_else(|_| "{}".to_string())
}

fn to_invalid_params(error: AppError) -> McpError {
    McpError::invalid_params(error.to_string(), None)
}

fn to_internal_error(error: AppError) -> McpError {
    McpError::internal_error(error.to_string(), None)
}
