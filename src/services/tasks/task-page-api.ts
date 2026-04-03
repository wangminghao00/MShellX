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

export async function syncTaskRecordToScheduler(
  task: TaskRecord,
  upsertTask: (task: SchedulerTaskDefinition) => Promise<void>,
) {
  await upsertTask({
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
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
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
}: BootstrapOptions): Promise<TaskPageBootstrapData> {
  const [connectionResponse, scriptRecords, runtimeEvents, schedulerTasks] = await Promise.all([
    listConnections(),
    listScripts(),
    listRuns().catch(() => []),
    listTasks(),
  ]);
  const connections = mapConnectionOptions(connectionResponse);
  const scripts = mapScriptOptions(scriptRecords);

  return {
    connections,
    scripts,
    scriptRecords,
    tasks: schedulerTasks.map(mapSchedulerTaskToRecord),
    runtimeEvents,
  };
}
