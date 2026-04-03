import type { ConnectionProtocol } from "@models/connections/connection-types";

export type TaskCondition = "always" | "onSuccess" | "onFailure";
export type TaskScheduleKind = "minutes" | "hours" | "daily";

export interface TaskSchedule {
  kind: TaskScheduleKind;
  every: number;
  hour: number;
  minute: number;
}

export interface TaskStep {
  id: string;
  scriptId: string;
  condition: TaskCondition;
}

export interface TaskRecord {
  id: string;
  name: string;
  connectionId: string;
  schedule: TaskSchedule;
  maxRetries: number;
  retryDelaySeconds: number;
  enabled: boolean;
  steps: TaskStep[];
  createdAt: number;
  updatedAt: number;
}

export interface TaskDraft {
  name: string;
  connectionId: string;
  schedule: TaskSchedule;
  maxRetries: number;
  retryDelaySeconds: number;
  enabled: boolean;
  steps: TaskStep[];
}

export interface TaskRuntimeEvent {
  taskId: string;
  taskName: string;
  status: string;
  message: string;
  createdAt: number;
}

export interface ConnectionOption {
  id: string;
  name: string;
  protocol: ConnectionProtocol;
  host: string;
  port: number;
  schedulable: boolean;
}

export interface ScriptOption {
  id: string;
  name: string;
  commandsCount: number;
}

export function isSchedulerSupportedProtocol(
  protocol: ConnectionProtocol | string | null | undefined,
): protocol is "ssh" | "mosh" {
  return protocol === "ssh" || protocol === "mosh";
}

export function isSchedulableConnectionOption(
  connection: Pick<ConnectionOption, "schedulable"> | null | undefined,
): boolean {
  return Boolean(connection?.schedulable);
}
