import type { TaskDraft, TaskStep } from "@models/tasks/task-model";

export function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createStep(scriptId: string, condition: TaskStep["condition"] = "always"): TaskStep {
  return {
    id: createId("step"),
    scriptId,
    condition,
  };
}

export function createDefaultTaskDraft(
  defaultConnectionId: string,
  defaultScriptId: string
): TaskDraft {
  return {
    name: "",
    connectionId: defaultConnectionId,
    cronExpression: "0 * * * *",
    enabled: true,
    steps: [createStep(defaultScriptId, "always")],
  };
}

export function normalizeTaskDraft(draft: TaskDraft): TaskDraft {
  return {
    ...draft,
    name: draft.name.trim(),
    cronExpression: draft.cronExpression.trim(),
    steps: draft.steps.map((step, index) => ({
      ...step,
      condition: index === 0 ? "always" : step.condition,
    })),
  };
}
