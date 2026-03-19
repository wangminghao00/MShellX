import type {
  ScriptOption,
  TaskCondition,
  TaskRecord,
} from "@models/tasks/task-model";

export function describeTaskSteps(
  task: TaskRecord,
  scripts: ScriptOption[],
  isEnglish: boolean,
): string {
  const scriptMap = new Map(scripts.map((item) => [item.id, item]));
  const parts = task.steps.map((step, index) => {
    const script = scriptMap.get(step.scriptId);
    const name = script?.name ?? (isEnglish ? "Unknown Script" : "未知脚本");
    if (index === 0 || step.condition === "always") return name;
    if (step.condition === "onSuccess") {
      return isEnglish ? `[if success] ${name}` : `[前一步成功] ${name}`;
    }
    return isEnglish ? `[if failed] ${name}` : `[前一步失败] ${name}`;
  });
  return parts.join(" -> ");
}

export function mapSchedulerTaskToRecord(task: {
  id: string;
  name: string;
  connectionId: string;
  cronExpression: string;
  enabled: boolean;
  steps: Array<{
    sourceStepId?: string | null;
    sourceScriptId?: string | null;
    condition: TaskCondition;
  }>;
  createdAt?: number;
  updatedAt?: number;
}): TaskRecord {
  const uniqueSteps = new Map<string, TaskRecord["steps"][number]>();
  task.steps.forEach((step, index) => {
    const sourceStepId = step.sourceStepId ?? `${task.id}-step-${index}`;
    const sourceScriptId = step.sourceScriptId ?? "";
    if (!uniqueSteps.has(sourceStepId)) {
      uniqueSteps.set(sourceStepId, {
        id: sourceStepId,
        scriptId: sourceScriptId,
        condition: step.condition,
      });
    }
  });

  return {
    id: task.id,
    name: task.name,
    connectionId: task.connectionId,
    cronExpression: task.cronExpression,
    enabled: task.enabled,
    steps: [...uniqueSteps.values()].filter((step) => step.scriptId),
    createdAt: task.createdAt ?? 0,
    updatedAt: task.updatedAt ?? 0,
  };
}
