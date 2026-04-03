use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerTaskStep {
    pub id: String,
    pub script_id: String,
    pub condition: SchedulerTaskCondition,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SchedulerTaskCondition {
    Always,
    OnSuccess,
    OnFailure,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum SchedulerTaskScheduleKind {
    Minutes,
    Hours,
    Daily,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerTaskSchedule {
    pub kind: SchedulerTaskScheduleKind,
    pub every: u32,
    pub hour: u32,
    pub minute: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerTaskDefinition {
    pub id: String,
    pub name: String,
    pub connection_id: String,
    pub schedule: SchedulerTaskSchedule,
    pub max_retries: u32,
    pub retry_delay_seconds: u64,
    pub enabled: bool,
    pub steps: Vec<SchedulerTaskStep>,
    #[serde(default = "default_scheduler_timestamp")]
    pub created_at: i64,
    #[serde(default = "default_scheduler_timestamp")]
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulerTaskEvent {
    pub task_id: String,
    pub task_name: String,
    pub status: String,
    pub message: String,
    pub created_at: i64,
}

#[derive(Debug, Clone)]
pub struct SchedulerRunState {
    pub task_id: String,
    pub status: String,
    pub attempt: i64,
    pub current_step_index: i64,
    pub last_success: bool,
    pub last_message: String,
    pub updated_at: i64,
}

fn default_scheduler_timestamp() -> i64 {
    crate::utils::unix_timestamp_ms() as i64
}
