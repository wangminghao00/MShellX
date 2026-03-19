import type {
  ConnectionOption,
  ScriptOption,
  TaskRecord,
  TaskStep,
} from "@models/tasks/task-model";
import {
  readBrowserJson,
  removeBrowserStorage,
} from "@services/client/browser-storage";

const TASKS_STORAGE_KEY = "mshellx-tasks-v1";

function isTaskStep(value: unknown): value is TaskStep {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<TaskStep>;
  return (
    typeof data.id === "string" &&
    typeof data.scriptId === "string" &&
    (data.condition === "always" ||
      data.condition === "onSuccess" ||
      data.condition === "onFailure")
  );
}

function isTaskRecord(value: unknown): value is TaskRecord {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<TaskRecord>;
  return (
    typeof data.id === "string" &&
    typeof data.name === "string" &&
    typeof data.connectionId === "string" &&
    typeof data.cronExpression === "string" &&
    typeof data.enabled === "boolean" &&
    Array.isArray(data.steps) &&
    data.steps.every(isTaskStep) &&
    typeof data.createdAt === "number" &&
    Number.isFinite(data.createdAt) &&
    typeof data.updatedAt === "number" &&
    Number.isFinite(data.updatedAt)
  );
}

export function loadLegacyTasksFromStorage(
  connectionOptions: ConnectionOption[],
  scriptOptions: ScriptOption[],
): TaskRecord[] {
  const parsed = readBrowserJson(TASKS_STORAGE_KEY);
  if (!Array.isArray(parsed)) return [];

  const connectionSet = new Set(connectionOptions.map((item) => item.id));
  const scriptSet = new Set(scriptOptions.map((item) => item.id));

  return parsed
    .filter(isTaskRecord)
    .map((task) => ({
      ...task,
      name: task.name.trim(),
      cronExpression: task.cronExpression.trim(),
      steps: task.steps
        .filter((step) => scriptSet.has(step.scriptId))
        .map((step, index) => ({
          ...step,
          condition: index === 0 ? "always" : step.condition,
        })),
    }))
    .filter(
      (task) =>
        task.name.length > 0 &&
        task.cronExpression.length > 0 &&
        connectionSet.has(task.connectionId) &&
        task.steps.length > 0,
    )
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

export function clearLegacyTaskMigrationStorage() {
  try {
    removeBrowserStorage(TASKS_STORAGE_KEY);
  } catch {
    return;
  }
}
