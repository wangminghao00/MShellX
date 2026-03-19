import { tauriInvoke } from "@services/client/tauri-client";

export type LogEntry = {
  level: string;
  source: string;
  message: string;
  createdAt: number;
};

export function getLogs() {
  return tauriInvoke<LogEntry[]>("logs_get");
}

export function clearLogs() {
  return tauriInvoke("logs_clear");
}

export function setLogsEnabled(enabled: boolean) {
  return tauriInvoke("logs_set_enabled", { enabled });
}

