import { tauriInvoke } from "@services/client/tauri-client";

export type SchedulerTaskCondition = "always" | "onSuccess" | "onFailure";

export type SchedulerTaskStep = {
  id: string;
  command: string;
  condition: SchedulerTaskCondition;
  sourceStepId?: string | null;
  sourceScriptId?: string | null;
};

export type SchedulerTaskDefinition = {
  id: string;
  name: string;
  connectionId: string;
  cronExpression: string;
  enabled: boolean;
  steps: SchedulerTaskStep[];
  createdAt?: number;
  updatedAt?: number;
};

export type SchedulerTaskEvent = {
  taskId: string;
  taskName: string;
  status: string;
  message: string;
  createdAt: number;
};

export function upsertSchedulerTask(task: SchedulerTaskDefinition) {
  return tauriInvoke("scheduler_upsert_task", { task });
}

export function removeSchedulerTask(taskId: string) {
  return tauriInvoke("scheduler_remove_task", { taskId });
}

export function runSchedulerTaskNow(taskId: string) {
  return tauriInvoke("scheduler_run_now", { taskId });
}

export function listSchedulerTasks() {
  return tauriInvoke<SchedulerTaskDefinition[]>("scheduler_list_tasks");
}

export function listSchedulerRuns(taskId?: string) {
  return tauriInvoke<SchedulerTaskEvent[]>("scheduler_list_runs", { taskId: taskId ?? null });
}

