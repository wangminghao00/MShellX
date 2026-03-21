use serde_json::Value;

use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};

use super::dispatch_common::{to_value, WindowIdArgs};

pub(super) async fn handle_realtime(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "realtime_get_config" => Some({
            let args: WindowIdArgs = serde_json::from_value(payload.clone()).map_err(|error| {
                AppError::Other(format!("Decode realtime_get_config args failed: {error}"))
            })?;
            let window_id = normalize_required_string(args.window_id, "window_id")?;
            to_value(context.realtime().get_config(window_id).await?)
        }),
        _ => None,
    };

    Ok(result)
}
