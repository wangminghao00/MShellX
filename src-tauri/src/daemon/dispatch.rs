mod dispatch_common;
mod dispatch_connections;
mod dispatch_desktop;
mod dispatch_realtime;
mod dispatch_remote;
mod dispatch_runtime;
mod dispatch_scheduler;
mod dispatch_workspace_windows;

use serde_json::{json, Value};

use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};

pub async fn handle_invoke(
    context: &DaemonContext,
    command: &str,
    payload: Value,
) -> Result<Value> {
    if command == "daemon_ping" {
        return Ok(json!({ "status": "ok" }));
    }

    if let Some(result) = dispatch_connections::handle_connections(context, command, &payload)? {
        return result;
    }
    if let Some(result) = dispatch_runtime::handle_runtime(context, command, &payload).await? {
        return result;
    }
    if let Some(result) = dispatch_desktop::handle_desktop(context, command, &payload).await? {
        return result;
    }
    if let Some(result) = dispatch_remote::handle_remote(context, command, &payload).await? {
        return result;
    }
    if let Some(result) = dispatch_scheduler::handle_scheduler(context, command, &payload).await? {
        return result;
    }
    if let Some(result) = dispatch_realtime::handle_realtime(context, command, &payload).await? {
        return result;
    }
    if let Some(result) =
        dispatch_workspace_windows::handle_workspace_windows(context, command, &payload)?
    {
        return result;
    }

    Err(AppError::Other(format!(
        "Unsupported daemon command: {command}"
    )))
}
