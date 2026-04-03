mod execution;
mod storage;
mod types;

use std::sync::Arc;

use dashmap::DashMap;
use tokio::sync::RwLock;
use tokio_cron_scheduler::{Job, JobScheduler};

use crate::core::runtime_session::EphemeralRemoteExecPort;
use crate::errors::{AppError, Result};
use crate::infrastructure::realtime::WebSocketService;
use crate::services::ConnectionService;
use crate::types::ConnectionProtocol;

use self::execution::execute_task;
use self::storage::{
    delete_run_state, delete_task, list_incomplete_run_states, list_runs, load_tasks, persist_task,
};
pub use self::types::{
    SchedulerRunState, SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskEvent,
    SchedulerTaskSchedule, SchedulerTaskScheduleKind, SchedulerTaskStep,
};

#[derive(Clone)]
pub struct SchedulerService {
    scheduler: Arc<RwLock<Option<JobScheduler>>>,
    jobs: Arc<DashMap<String, uuid::Uuid>>,
    tasks: Arc<DashMap<String, SchedulerTaskDefinition>>,
    connections: ConnectionService,
    remote_exec: Arc<dyn EphemeralRemoteExecPort>,
    realtime: WebSocketService,
}

impl SchedulerService {
    #[must_use]
    pub fn new(
        connections: ConnectionService,
        remote_exec: Arc<dyn EphemeralRemoteExecPort>,
        realtime: WebSocketService,
    ) -> Self {
        Self {
            scheduler: Arc::new(RwLock::new(None)),
            jobs: Arc::new(DashMap::new()),
            tasks: Arc::new(DashMap::new()),
            connections,
            remote_exec,
            realtime,
        }
    }

    pub async fn ensure_started(&self) -> Result<()> {
        if self.scheduler.read().await.is_some() {
            return Ok(());
        }

        let scheduler = JobScheduler::new()
            .await
            .map_err(|error| AppError::Other(format!("Create scheduler failed - {error}")))?;
        scheduler
            .start()
            .await
            .map_err(|error| AppError::Other(format!("Start scheduler failed - {error}")))?;
        *self.scheduler.write().await = Some(scheduler);
        Ok(())
    }

    pub async fn upsert_task(&self, task: SchedulerTaskDefinition) -> Result<()> {
        validate_task_shape(&task)?;
        self.validate_task_connection(&task)?;
        self.ensure_started().await?;
        self.remove_task(&task.id).await?;
        persist_task(&task)?;

        self.tasks.insert(task.id.clone(), task.clone());
        if !task.enabled {
            return Ok(());
        }

        let connections = self.connections.clone();
        let remote_exec = self.remote_exec.clone();
        let realtime = self.realtime.clone();
        let task_clone = task.clone();
        let schedule_expression = build_schedule_expression(&task.schedule);

        let job = Job::new_async(schedule_expression.as_str(), move |_id, _lock| {
            let connections = connections.clone();
            let remote_exec = remote_exec.clone();
            let realtime = realtime.clone();
            let task = task_clone.clone();
            Box::pin(async move {
                let _ = execute_task(&connections, remote_exec, &realtime, &task).await;
            })
        })
        .map_err(|error| AppError::Other(format!("Create scheduled job failed - {error}")))?;

        let guid = job.guid();
        if let Some(scheduler) = self.scheduler.read().await.as_ref() {
            scheduler
                .add(job)
                .await
                .map_err(|error| AppError::Other(format!("Register scheduled job failed - {error}")))?;
        }

        self.jobs.insert(task.id.clone(), guid);
        Ok(())
    }

    pub async fn remove_task(&self, task_id: &str) -> Result<()> {
        if let Some((_, guid)) = self.jobs.remove(task_id) {
            if let Some(scheduler) = self.scheduler.read().await.as_ref() {
                let _ = scheduler.remove(&guid).await;
            }
        }
        let _ = delete_run_state(task_id);
        delete_task(task_id)?;
        self.tasks.remove(task_id);
        Ok(())
    }

    pub fn list_tasks(&self) -> Vec<SchedulerTaskDefinition> {
        let mut tasks = self
            .tasks
            .iter()
            .map(|entry| entry.value().clone())
            .collect::<Vec<_>>();
        tasks.sort_by(|left, right| right.updated_at.cmp(&left.updated_at));
        tasks
    }

    pub async fn run_now(&self, task_id: &str) -> Result<()> {
        let task = self
            .tasks
            .get(task_id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| AppError::Other(format!("Task not found: {task_id}")))?;
        self.validate_task_connection(&task)?;
        execute_task(
            &self.connections,
            self.remote_exec.clone(),
            &self.realtime,
            &task,
        )
        .await
    }

    pub async fn restore_tasks(&self) -> Result<()> {
        self.ensure_started().await?;
        let tasks = load_tasks()?;
        for task in tasks {
            match self.validate_task_connection(&task) {
                Ok(()) => self.upsert_task(task).await?,
                Err(error) => {
                    log::warn!(
                        "Skip scheduler registration for task {}: {}",
                        task.id,
                        error
                    );
                    self.tasks.insert(task.id.clone(), task);
                }
            }
        }
        let incomplete = list_incomplete_run_states()?;
        for state in incomplete {
            if let Some(task) = self
                .tasks
                .get(&state.task_id)
                .map(|entry| entry.value().clone())
            {
                let connections = self.connections.clone();
                let remote_exec = self.remote_exec.clone();
                let realtime = self.realtime.clone();
                tokio::spawn(async move {
                    let _ = execute_task(&connections, remote_exec, &realtime, &task).await;
                });
            }
        }
        Ok(())
    }

    pub fn list_runs(&self, task_id: Option<&str>) -> Result<Vec<SchedulerTaskEvent>> {
        list_runs(task_id)
    }

    fn validate_task_connection(&self, task: &SchedulerTaskDefinition) -> Result<()> {
        let config = self.connections.get_runtime_config(&task.connection_id)?;
        if supports_scheduler_protocol(config.protocol) {
            return Ok(());
        }

        Err(AppError::Other(format!(
            "Scheduler only supports SSH or MOSH connections. Task `{}` uses unsupported protocol {}.",
            task.name,
            scheduler_protocol_label(config.protocol)
        )))
    }
}

fn supports_scheduler_protocol(protocol: ConnectionProtocol) -> bool {
    matches!(protocol, ConnectionProtocol::Ssh | ConnectionProtocol::Mosh)
}

fn scheduler_protocol_label(protocol: ConnectionProtocol) -> &'static str {
    match protocol {
        ConnectionProtocol::Ssh => "SSH",
        ConnectionProtocol::Mosh => "MOSH",
        ConnectionProtocol::Telnet => "Telnet",
        ConnectionProtocol::Rlogin => "Rlogin",
        ConnectionProtocol::Serial => "Serial",
        ConnectionProtocol::Rdp => "RDP",
        ConnectionProtocol::Vnc => "VNC",
    }
}

fn build_schedule_expression(schedule: &SchedulerTaskSchedule) -> String {
    match schedule.kind {
        SchedulerTaskScheduleKind::Minutes => format!("0 */{} * * * *", schedule.every),
        SchedulerTaskScheduleKind::Hours => {
            format!("0 {} */{} * * *", schedule.minute, schedule.every)
        }
        SchedulerTaskScheduleKind::Daily => {
            format!("0 {} {} * * *", schedule.minute, schedule.hour)
        }
    }
}

fn validate_task_schedule(schedule: &SchedulerTaskSchedule) -> Result<()> {
    match schedule.kind {
        SchedulerTaskScheduleKind::Minutes => {
            if schedule.every == 0 || schedule.every > 59 {
                return Err(AppError::InvalidPayload(
                    "task.schedule.every must be between 1 and 59 for minute schedules"
                        .to_string(),
                ));
            }
        }
        SchedulerTaskScheduleKind::Hours => {
            if schedule.every == 0 || schedule.every > 23 {
                return Err(AppError::InvalidPayload(
                    "task.schedule.every must be between 1 and 23 for hourly schedules"
                        .to_string(),
                ));
            }
            if schedule.minute > 59 {
                return Err(AppError::InvalidPayload(
                    "task.schedule.minute must be between 0 and 59".to_string(),
                ));
            }
        }
        SchedulerTaskScheduleKind::Daily => {
            if schedule.hour > 23 {
                return Err(AppError::InvalidPayload(
                    "task.schedule.hour must be between 0 and 23".to_string(),
                ));
            }
            if schedule.minute > 59 {
                return Err(AppError::InvalidPayload(
                    "task.schedule.minute must be between 0 and 59".to_string(),
                ));
            }
        }
    }

    Ok(())
}

fn validate_task_shape(task: &SchedulerTaskDefinition) -> Result<()> {
    if task.id.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired("task.id"));
    }
    if task.name.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired("task.name"));
    }
    if task.connection_id.trim().is_empty() {
        return Err(AppError::InvalidArgumentRequired("task.connectionId"));
    }
    validate_task_schedule(&task.schedule)?;
    if task.retry_delay_seconds == 0 {
        return Err(AppError::InvalidArgumentPositive("task.retryDelaySeconds"));
    }
    if task.steps.is_empty() {
        return Err(AppError::InvalidPayload(
            "scheduler task must contain at least one step".to_string(),
        ));
    }
    for step in &task.steps {
        if step.id.trim().is_empty() {
            return Err(AppError::InvalidArgumentRequired("task.steps[].id"));
        }
        if step.script_id.trim().is_empty() {
            return Err(AppError::InvalidArgumentRequired("task.steps[].scriptId"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{build_schedule_expression, supports_scheduler_protocol, validate_task_shape};
    use crate::types::ConnectionProtocol;
    use crate::services::scheduler::{
        SchedulerTaskCondition, SchedulerTaskDefinition, SchedulerTaskSchedule,
        SchedulerTaskScheduleKind, SchedulerTaskStep,
    };
    use tokio_cron_scheduler::Job;

    #[test]
    fn scheduler_only_allows_ssh_backed_protocols() {
        assert!(supports_scheduler_protocol(ConnectionProtocol::Ssh));
        assert!(supports_scheduler_protocol(ConnectionProtocol::Mosh));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Telnet));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Rlogin));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Serial));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Rdp));
        assert!(!supports_scheduler_protocol(ConnectionProtocol::Vnc));
    }

    #[test]
    fn scheduler_task_shape_requires_script_references() {
        let task = SchedulerTaskDefinition {
            id: "task-1".to_string(),
            name: "Nightly".to_string(),
            connection_id: "conn-1".to_string(),
            schedule: SchedulerTaskSchedule {
                kind: SchedulerTaskScheduleKind::Hours,
                every: 1,
                hour: 0,
                minute: 0,
            },
            max_retries: 3,
            retry_delay_seconds: 5,
            enabled: true,
            steps: vec![SchedulerTaskStep {
                id: "step-1".to_string(),
                script_id: "script-1".to_string(),
                condition: SchedulerTaskCondition::Always,
            }],
            created_at: 1,
            updated_at: 1,
        };

        assert!(validate_task_shape(&task).is_ok());
    }

    #[test]
    fn scheduler_builds_cron_from_structured_schedule() {
        let minutes = SchedulerTaskSchedule {
            kind: SchedulerTaskScheduleKind::Minutes,
            every: 15,
            hour: 0,
            minute: 0,
        };
        let hours = SchedulerTaskSchedule {
            kind: SchedulerTaskScheduleKind::Hours,
            every: 2,
            hour: 0,
            minute: 10,
        };
        let daily = SchedulerTaskSchedule {
            kind: SchedulerTaskScheduleKind::Daily,
            every: 1,
            hour: 9,
            minute: 30,
        };

        assert_eq!(build_schedule_expression(&minutes), "0 */15 * * * *");
        assert_eq!(build_schedule_expression(&hours), "0 10 */2 * * *");
        assert_eq!(build_schedule_expression(&daily), "0 30 9 * * *");
    }

    #[test]
    fn scheduler_generated_cron_is_accepted_by_job_scheduler() {
        let schedule = SchedulerTaskSchedule {
            kind: SchedulerTaskScheduleKind::Hours,
            every: 1,
            hour: 0,
            minute: 0,
        };

        let expression = build_schedule_expression(&schedule);
        let job = Job::new_async(expression, |_uuid, _lock| Box::pin(async move {}));

        assert!(job.is_ok());
    }
}
