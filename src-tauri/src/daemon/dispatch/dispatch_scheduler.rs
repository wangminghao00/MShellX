use serde::Deserialize;
use serde_json::Value;

use crate::api::tauri::support::normalize_required_string;
use crate::bootstrap::DaemonContext;
use crate::errors::{AppError, Result};
use crate::services::scheduler::SchedulerTaskDefinition;

use super::dispatch_common::{field, to_value};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskIdOptionalArgs {
    task_id: Option<String>,
}

pub(super) async fn handle_scheduler(
    context: &DaemonContext,
    command: &str,
    payload: &Value,
) -> Result<Option<Result<Value>>> {
    let result = match command {
        "scheduler_upsert_task" => Some({
            let task: SchedulerTaskDefinition = field(payload, "task")?;
            context.scheduler().upsert_task(task).await?;
            Ok(Value::Null)
        }),
        "scheduler_remove_task" => Some({
            let task_id =
                normalize_required_string(field::<String>(payload, "taskId")?, "task_id")?;
            context.scheduler().remove_task(&task_id).await?;
            Ok(Value::Null)
        }),
        "scheduler_run_now" => Some({
            let task_id =
                normalize_required_string(field::<String>(payload, "taskId")?, "task_id")?;
            context.scheduler().run_now(&task_id).await?;
            Ok(Value::Null)
        }),
        "scheduler_list_tasks" => Some(to_value(context.scheduler().list_tasks())),
        "scheduler_list_runs" => Some({
            let args: TaskIdOptionalArgs =
                serde_json::from_value(payload.clone()).map_err(|error| {
                    AppError::Other(format!("Decode scheduler_list_runs args failed: {error}"))
                })?;
            let task_id = args
                .task_id
                .map(|value| normalize_required_string(value, "task_id"))
                .transpose()?;
            to_value(context.scheduler().list_runs(task_id.as_deref())?)
        }),
        _ => None,
    };

    Ok(result)
}
