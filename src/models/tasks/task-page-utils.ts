import type {
  ScriptOption,
  TaskCondition,
  TaskRecord,
  TaskSchedule,
} from "@models/tasks/task-model";
import type { TranslateFn } from "@i18n/messages";

type SchedulerTaskRecordSource = {
  id: string;
  name: string;
  connectionId: string;
  schedule: TaskSchedule;
  maxRetries: number;
  retryDelaySeconds: number;
  enabled: boolean;
  steps: Array<{
    id: string;
    scriptId: string;
    condition: TaskCondition;
  }>;
  createdAt?: number;
  updatedAt?: number;
};

export function describeTaskSteps(
  task: TaskRecord,
  scripts: ScriptOption[],
  t: TranslateFn,
): string {
  const scriptMap = new Map(scripts.map((item) => [item.id, item]));
  const parts = task.steps.map((step, index) => {
    const script = scriptMap.get(step.scriptId);
    const name = script?.name ?? t("taskDetails.unknownScript");
    if (index === 0 || step.condition === "always") return name;
    if (step.condition === "onSuccess") {
      return `[${t("taskPage.conditionSuccess")}] ${name}`;
    }
    return `[${t("taskPage.conditionFailure")}] ${name}`;
  });
  return parts.join(" -> ");
}

export function mapSchedulerTaskToRecord(task: SchedulerTaskRecordSource): TaskRecord {
  const createdAt = task.createdAt ?? task.updatedAt ?? Date.now();
  const updatedAt = task.updatedAt ?? task.createdAt ?? createdAt;

  return {
    id: task.id,
    name: task.name,
    connectionId: task.connectionId,
    schedule: task.schedule,
    maxRetries: task.maxRetries,
    retryDelaySeconds: task.retryDelaySeconds,
    enabled: task.enabled,
    steps: task.steps.map((step) => ({
      id: step.id,
      scriptId: step.scriptId,
      condition: step.condition,
    })),
    createdAt,
    updatedAt,
  };
}

function formatClockPart(value: number) {
  return String(value).padStart(2, "0");
}

export function formatTaskScheduleTime(schedule: TaskSchedule) {
  return `${formatClockPart(schedule.hour)}:${formatClockPart(schedule.minute)}`;
}

export function formatTaskSchedule(
  schedule: TaskSchedule,
  t: TranslateFn,
): string {
  if (schedule.kind === "minutes") {
    return t("taskPage.scheduleSummaryMinutes", { count: schedule.every });
  }

  if (schedule.kind === "hours") {
    return t("taskPage.scheduleSummaryHours", {
      count: schedule.every,
      minute: formatClockPart(schedule.minute),
    });
  }

  return t("taskPage.scheduleSummaryDaily", {
    time: formatTaskScheduleTime(schedule),
  });
}
