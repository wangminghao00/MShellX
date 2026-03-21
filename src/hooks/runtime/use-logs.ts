"use client";

import { useEffect, useState } from "react";
import { useSystemTopic } from "@hooks/runtime/use-system-topic";
import { SYSTEM_TOPICS } from "@models/runtime/system-topics";
import {
  clearLogs,
  getLogs,
  setLogsEnabled,
  type LogEntry,
} from "@services/api/logs";
import { ensureApiArray, ensureApiSuccess } from "@services/client/tauri-client";

export type { LogEntry };

export function useLogs() {
  const [initialLogs, setInitialLogs] = useState<LogEntry[]>([]);
  const { messages } = useSystemTopic<LogEntry>(SYSTEM_TOPICS.logger);

  useEffect(() => {
    void getLogs()
      .then((entries) => setInitialLogs(ensureApiArray(entries)))
      .catch(() => undefined);
  }, []);

  const logs = [
    ...messages,
    ...initialLogs.filter(
      (entry) =>
        !messages.some(
          (item) =>
            item.createdAt === entry.createdAt && item.message === entry.message,
        ),
    ),
  ].slice(0, 500);

  const clear = async () => {
    ensureApiSuccess(await clearLogs());
    setInitialLogs([]);
  };

  const setEnabled = async (enabled: boolean) => {
    ensureApiSuccess(await setLogsEnabled(enabled));
  };

  return {
    logs,
    clear,
    setEnabled,
  };
}
