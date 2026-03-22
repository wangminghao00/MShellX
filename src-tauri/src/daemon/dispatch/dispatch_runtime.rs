use serde::Deserialize;
use serde_json::Value;

use crate::api::tauri::ssh_known_hosts::SshKnownHostApproveRequest;
use crate::api::tauri::support::{normalize_required_string, require_positive_dimension};
use crate::application::{OpenSessionRequest, RuntimeDesktopPreferences, TerminalConnectRequest};
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::services::ssh::{SshKnownHostTarget, SshKnownHosts};

use super::dispatch_common::{field, request, to_value};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConnectionIdArgs {
    connection_id: String,
    desktop_preferences: Option<RuntimeDesktopPreferences>,
}

pub(super) async fn handle_runtime(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "runtime_sessions_open_connection" => Some({
            let args: ConnectionIdArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!(
                        "Decode runtime_sessions_open_connection args failed: {error}"
                    ))
                })?;
            let connection_id = normalize_required_string(args.connection_id, "connection_id")?;
            to_value(
                context
                    .runtime_sessions()
                    .open_connection(&connection_id, args.desktop_preferences)
                    .await?,
            )
        }),
        "runtime_sessions_open" => Some({
            let request: OpenSessionRequest = request(payload)?;
            to_value(context.runtime_sessions().open_session(request).await?)
        }),
        "runtime_sessions_close" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            context.runtime_sessions().close(&session_id).await?;
            Ok(Value::Null)
        }),
        "runtime_sessions_reconnect" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.runtime_sessions().reconnect(&session_id).await?)
        }),
        "runtime_sessions_get" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.runtime_sessions().get(&session_id)?)
        }),
        "runtime_sessions_list" => Some(to_value(context.runtime_sessions().list())),
        "runtime_sessions_peek_startup_vnc_cli_request" => Some(to_value(
            context.runtime_sessions().peek_startup_vnc_cli_request()?,
        )),
        "runtime_sessions_launch_startup_vnc_cli_request" => Some(to_value(
            context
                .runtime_sessions()
                .launch_startup_vnc_cli_request()
                .await?,
        )),
        "ssh_known_hosts_approve" => Some({
            let request: SshKnownHostApproveRequest = request(payload)?;
            let host = normalize_required_string(request.host, "host")?;
            let port = require_positive_dimension(request.port, "port")?;
            let key_type = normalize_required_string(request.key_type, "key_type")?;
            let fingerprint =
                normalize_required_string(request.fingerprint_sha256, "fingerprint_sha256")?;
            SshKnownHosts::new().approve(
                &SshKnownHostTarget::new(&host, port),
                &key_type,
                &fingerprint,
            )?;
            Ok(Value::Null)
        }),
        "terminal_sessions_open" => Some({
            let request: TerminalConnectRequest = request(payload)?;
            to_value(context.terminal_sessions().open(request).await?)
        }),
        "terminal_sessions_snapshot" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            to_value(context.terminal_sessions().snapshot(&session_id).await?)
        }),
        "terminal_sessions_write" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            let data = field::<String>(payload, "data")?;
            context.terminal_sessions().write(&session_id, &data).await?;
            Ok(Value::Null)
        }),
        "terminal_sessions_resize" => Some({
            let session_id =
                normalize_required_string(field::<String>(payload, "sessionId")?, "session_id")?;
            let rows = field::<u16>(payload, "rows")?;
            let cols = field::<u16>(payload, "cols")?;
            context
                .terminal_sessions()
                .resize(&session_id, rows, cols)
                .await?;
            Ok(Value::Null)
        }),
        _ => None,
    };

    Ok(result)
}
