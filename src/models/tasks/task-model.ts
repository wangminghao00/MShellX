export type TaskCondition = "always" | "onSuccess" | "onFailure";

export interface TaskStep {
  id: string;
  scriptId: string;
  condition: TaskCondition;
}

export interface TaskRecord {
  id: string;
  name: string;
  connectionId: string;
  cronExpression: string;
  enabled: boolean;
  steps: TaskStep[];
  createdAt: number;
  updatedAt: number;
}

export interface TaskDraft {
  name: string;
  connectionId: string;
  cronExpression: string;
  enabled: boolean;
  steps: TaskStep[];
}

export interface ConnectionOption {
  id: string;
  name: string;
  protocol: string;
  host: string;
  port: number;
}

export interface ScriptOption {
  id: string;
  name: string;
  commandsCount: number;
}
