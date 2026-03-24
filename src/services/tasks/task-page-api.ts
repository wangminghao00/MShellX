import type { ScriptRecord } from "@models/scripts/script-model";
import { listConnections } from "@services/api/connections";
import { listScripts } from "@services/api/scripts";
import type {
  SchedulerTaskDefinition,
  SchedulerTaskEvent,
} from "@services/api/scheduler";
import type {
  ConnectionOption,
  ScriptOption,
  TaskRecord,
} from "@models/tasks/task-model";
import {
  clearLegacyTaskMigrationStorage,
  loadLegacyTasksFromStorage,
} from "@services/tasks/task-migration-storage";
import { mapSchedulerTaskToRecord } from "@models/tasks/task-page-utils";
import { ensureApiArray } from "@services/client/tauri-client";
import { isSchedulerSupportedProtocol as supportsSchedulerProtocol } from "@models/tasks/task-model";

export type TaskPageBootstrapData = {
  connections: ConnectionOption[];
  scripts: ScriptOption[];
  scriptRecords: ScriptRecord[];
  tasks: TaskRecord[];
  runtimeEvents: SchedulerTaskEvent[];
};

type BootstrapOptions = {
  listRuns: (taskId?: string) => Promise<SchedulerTaskEvent[]>;
  listTasks: () => Promise<SchedulerTaskDefinition[]>;
  upsertTask: (task: SchedulerTaskDefinition) => Promise<void>;
};

export function mapConnectionOptions(
  items: Awaited<ReturnType<typeof listConnections>>,
): ConnectionOption[] {
  return ensureApiArray(items)
    .flatMap((item) =>
      item.kind === "config"
        ? [{
            id: item.id,
            name: item.name,
            protocol: item.protocol,
            host: item.host,
            port: item.port,
            schedulable: supportsSchedulerProtocol(item.protocol),
          }]
        : [],
    )
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function mapScriptOptions(records: ScriptRecord[]): ScriptOption[] {
  return records.map((item) => ({
    id: item.id,
    name: item.name,
    commandsCount: item.commands.length,
  }));
}

export function buildSchedulerSteps(
  task: TaskRecord,
  rawScriptMap: Map<string, ScriptRecord>,
) {
  return task.steps.flatMap((step) => {
    const script = rawScriptMap.get(step.scriptId);
    if (!script) return [];
    return script.commands.map((command, index) => ({
      id: `${step.id}-${index}`,
      command,
      condition: step.condition,
      sourceStepId: step.id,
      sourceScriptId: step.scriptId,
    }));
  });
}

export async function syncTaskRecordToScheduler(
  task: TaskRecord,
  rawScriptMap: Map<string, ScriptRecord>,
  upsertTask: (task: SchedulerTaskDefinition) => Promise<void>,
) {
  await upsertTask({
    id: task.id,
    name: task.name,
    connectionId: task.connectionId,
    cronExpression: task.cronExpression,
    enabled: task.enabled,
    steps: buildSchedulerSteps(task, rawScriptMap),
  });
}

export async function loadTaskScriptData() {
  const records = await listScripts();
  return {
    records,
    options: mapScriptOptions(records),
  };
}

export async function bootstrapTaskPageData({
  listRuns,
  listTasks,
  upsertTask,
}: BootstrapOptions): Promise<TaskPageBootstrapData> {
  const [connectionResponse, scriptRecords, runtimeEvents] = await Promise.all([
    listConnections(),
    listScripts(),
    listRuns().catch(() => []),
  ]);
  const connections = mapConnectionOptions(connectionResponse);
  const scripts = mapScriptOptions(scriptRecords);
  const rawScriptMap = new Map(scriptRecords.map((script) => [script.id, script]));
  const schedulerTasks = await listTasks();

  if (schedulerTasks.length > 0) {
    return {
      connections,
      scripts,
      scriptRecords,
      tasks: schedulerTasks.map(mapSchedulerTaskToRecord),
      runtimeEvents,
    };
  }

  const migrationTasks = loadLegacyTasksFromStorage(connections, scripts);
  if (migrationTasks.length > 0) {
    await Promise.all(
      migrationTasks.map((task) =>
        syncTaskRecordToScheduler(task, rawScriptMap, upsertTask),
      ),
    );
    clearLegacyTaskMigrationStorage();
    const reloadedTasks = await listTasks();
    return {
      connections,
      scripts,
      scriptRecords,
      tasks: reloadedTasks.map(mapSchedulerTaskToRecord),
      runtimeEvents,
    };
  }

  return {
    connections,
    scripts,
    scriptRecords,
    tasks: [],
    runtimeEvents,
  };
}
