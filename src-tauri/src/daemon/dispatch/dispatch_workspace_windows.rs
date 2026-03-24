use serde::Deserialize;
use serde_json::Value;

use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::types::{
    WorkspaceWindowIntentAbortRequest, WorkspaceWindowIntentCreateRequest,
    WorkspaceWindowIntentLookupRequest,
};

use super::dispatch_common::{request, to_value};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceWindowIntentCreateArgs {
    source_window_id: String,
    request: WorkspaceWindowIntentCreateRequest,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceWindowIntentActorArgs {
    target_window_id: String,
    request: WorkspaceWindowIntentLookupRequest,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WorkspaceWindowIntentAbortArgs {
    actor_window_id: String,
    request: WorkspaceWindowIntentAbortRequest,
}

pub(super) fn handle_workspace_windows(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "workspace_windows_create_intent" => Some({
            let args: WorkspaceWindowIntentCreateArgs = serde_json::from_value(payload.clone())
                .map_err(|error| {
                    AppError::Other(format!(
                        "Decode workspace_windows_create_intent args failed: {error}"
                    ))
                })?;
            let source_window_id =
                normalize_required_string(args.source_window_id, "source_window_id")?;
            to_value(
                context
                    .workspace_windows()
                    .create_intent(source_window_id, args.request)?,
            )
        }),
        "workspace_windows_claim_intent" => Some({
            let args: WorkspaceWindowIntentActorArgs = serde_json::from_value(payload.clone())
                .map_err(|error| {
                    AppError::Other(format!(
                        "Decode workspace_windows_claim_intent args failed: {error}"
                    ))
                })?;
            let target_window_id =
                normalize_required_string(args.target_window_id, "target_window_id")?;
            let intent_id = normalize_required_string(args.request.intent_id, "intent_id")?;
            to_value(
                context
                    .workspace_windows()
                    .claim_intent(&intent_id, target_window_id)?,
            )
        }),
        "workspace_windows_commit_intent" => Some({
            let args: WorkspaceWindowIntentActorArgs = serde_json::from_value(payload.clone())
                .map_err(|error| {
                    AppError::Other(format!(
                        "Decode workspace_windows_commit_intent args failed: {error}"
                    ))
                })?;
            let target_window_id =
                normalize_required_string(args.target_window_id, "target_window_id")?;
            let intent_id = normalize_required_string(args.request.intent_id, "intent_id")?;
            to_value(
                context
                    .workspace_windows()
                    .commit_intent(&intent_id, &target_window_id)?,
            )
        }),
        "workspace_windows_abort_intent" => Some({
            let args: WorkspaceWindowIntentAbortArgs = serde_json::from_value(payload.clone())
                .map_err(|error| {
                    AppError::Other(format!(
                        "Decode workspace_windows_abort_intent args failed: {error}"
                    ))
                })?;
            let _actor_window_id =
                normalize_required_string(args.actor_window_id, "actor_window_id")?;
            let intent_id = normalize_required_string(args.request.intent_id, "intent_id")?;
            to_value(
                context
                    .workspace_windows()
                    .abort_intent(&intent_id, args.request.reason)?,
            )
        }),
        "workspace_windows_get_intent" => Some({
            let request: WorkspaceWindowIntentLookupRequest = request(payload)?;
            let intent_id = normalize_required_string(request.intent_id, "intent_id")?;
            to_value(context.workspace_windows().get_intent(&intent_id)?)
        }),
        _ => None,
    };

    Ok(result)
}
