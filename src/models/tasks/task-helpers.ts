import type { TaskDraft, TaskSchedule, TaskScheduleKind, TaskStep } from "@models/tasks/task-model";

export type TaskSchedulePreview = {
  valid: boolean;
  errorCode: TaskScheduleValidationErrorCode | null;
  nextRunAt: number | null;
};

export type TaskScheduleValidationErrorCode =
  | "minutesRange"
  | "hoursRange"
  | "minuteOfHourRange"
  | "dailyHourRange"
  | "dailyMinuteRange"
  | "resolveNextRun";

const TASK_SCHEDULE_KINDS: TaskScheduleKind[] = ["minutes", "hours", "daily"];

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createStep(
  scriptId: string,
  condition: TaskStep["condition"] = "always",
): TaskStep {
  return {
    id: createId("step"),
    scriptId,
    condition,
  };
}

export function createTaskStepId(taskId: string, index: number): string {
  return `${taskId}-step-${index + 1}`;
}

export function assignTaskStepIds(taskId: string, steps: TaskStep[]): TaskStep[] {
  return steps.map((step, index) => ({
    ...step,
    id: createTaskStepId(taskId, index),
  }));
}

export function createDefaultTaskSchedule(): TaskSchedule {
  return {
    kind: "hours",
    every: 1,
    hour: 0,
    minute: 0,
  };
}

export function createDefaultTaskDraft(
  defaultConnectionId: string,
  defaultScriptId: string,
): TaskDraft {
  return {
    name: "",
    connectionId: defaultConnectionId,
    schedule: createDefaultTaskSchedule(),
    maxRetries: 3,
    retryDelaySeconds: 5,
    enabled: true,
    steps: [createStep(defaultScriptId, "always")],
  };
}

function clampInteger(
  value: number,
  min: number,
  max: number,
  fallback: number,
) {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

function normalizeTaskScheduleKind(kind: TaskSchedule["kind"]): TaskSchedule["kind"] {
  return TASK_SCHEDULE_KINDS.includes(kind) ? kind : "hours";
}

export function normalizeTaskSchedule(schedule: TaskSchedule): TaskSchedule {
  const kind = normalizeTaskScheduleKind(schedule.kind);
  const minute = clampInteger(schedule.minute, 0, 59, 0);

  if (kind === "minutes") {
    return {
      kind,
      every: clampInteger(schedule.every, 1, 59, 1),
      hour: 0,
      minute: 0,
    };
  }

  if (kind === "hours") {
    return {
      kind,
      every: clampInteger(schedule.every, 1, 23, 1),
      hour: 0,
      minute,
    };
  }

  return {
    kind,
    every: 1,
    hour: clampInteger(schedule.hour, 0, 23, 9),
    minute,
  };
}

export function normalizeTaskDraft(draft: TaskDraft): TaskDraft {
  return {
    ...draft,
    name: draft.name.trim(),
    schedule: normalizeTaskSchedule(draft.schedule),
    maxRetries: Number.isFinite(draft.maxRetries)
      ? Math.max(0, Math.min(10, Math.round(draft.maxRetries)))
      : 3,
    retryDelaySeconds: Number.isFinite(draft.retryDelaySeconds)
      ? Math.max(1, Math.min(300, Math.round(draft.retryDelaySeconds)))
      : 5,
    steps: draft.steps.map((step, index) => ({
      ...step,
      condition: index === 0 ? "always" : step.condition,
    })),
  };
}

function createScheduleError(
  errorCode: TaskScheduleValidationErrorCode,
): TaskSchedulePreview {
  return {
    valid: false,
    errorCode,
    nextRunAt: null,
  };
}

function matchesTaskSchedule(schedule: TaskSchedule, candidate: Date) {
  if (schedule.kind === "minutes") {
    return candidate.getMinutes() % schedule.every === 0;
  }

  if (schedule.kind === "hours") {
    return (
      candidate.getMinutes() === schedule.minute &&
      candidate.getHours() % schedule.every === 0
    );
  }

  return (
    candidate.getHours() === schedule.hour &&
    candidate.getMinutes() === schedule.minute
  );
}

function findNextTaskScheduleOccurrence(schedule: TaskSchedule, from = new Date()) {
  const candidate = new Date(from);
  candidate.setSeconds(0, 0);
  candidate.setMinutes(candidate.getMinutes() + 1);

  const maxIterations = 60 * 24 * 366;
  for (let index = 0; index < maxIterations; index += 1) {
    if (matchesTaskSchedule(schedule, candidate)) {
      return candidate;
    }
    candidate.setMinutes(candidate.getMinutes() + 1);
  }

  return null;
}

export function getTaskSchedulePreview(schedule: TaskSchedule): TaskSchedulePreview {
  const kind = normalizeTaskScheduleKind(schedule.kind);

  if (kind === "minutes" && (!Number.isFinite(schedule.every) || schedule.every < 1 || schedule.every > 59)) {
    return createScheduleError("minutesRange");
  }

  if (kind === "hours" && (!Number.isFinite(schedule.every) || schedule.every < 1 || schedule.every > 23)) {
    return createScheduleError("hoursRange");
  }

  if (kind === "hours" && (!Number.isFinite(schedule.minute) || schedule.minute < 0 || schedule.minute > 59)) {
    return createScheduleError("minuteOfHourRange");
  }

  if (
    kind === "daily" &&
    (!Number.isFinite(schedule.hour) || schedule.hour < 0 || schedule.hour > 23)
  ) {
    return createScheduleError("dailyHourRange");
  }

  if (
    kind === "daily" &&
    (!Number.isFinite(schedule.minute) || schedule.minute < 0 || schedule.minute > 59)
  ) {
    return createScheduleError("dailyMinuteRange");
  }

  const normalized = normalizeTaskSchedule(schedule);
  const nextRun = findNextTaskScheduleOccurrence(normalized);
  if (!nextRun) {
    return createScheduleError("resolveNextRun");
  }

  return {
    valid: true,
    errorCode: null,
    nextRunAt: nextRun.getTime(),
  };
}
