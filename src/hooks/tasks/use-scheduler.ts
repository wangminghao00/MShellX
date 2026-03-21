"use client";

import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  listSchedulerRuns,
  listSchedulerTasks,
  removeSchedulerTask,
  runSchedulerTaskNow,
  upsertSchedulerTask,
  type SchedulerTaskDefinition,
  type SchedulerTaskEvent,
} from "@services/api/scheduler";
import { ensureApiArray, ensureApiSuccess } from "@services/client/tauri-client";

export type { SchedulerTaskDefinition, SchedulerTaskEvent };

export function useScheduler(enabled = true) {
  const [events, setEvents] = useState<SchedulerTaskEvent[]>([]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void listen<SchedulerTaskEvent>("scheduler-task-event", (event) => {
      if (disposed) return;
      setEvents((prev) => [event.payload, ...prev].slice(0, 50));
    }).then((cleanup) => {
      if (disposed) {
        cleanup();
        return;
      }
      unlisten = cleanup;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [enabled]);

  return useMemo(
    () => ({
      events,
      upsertTask: async (task: SchedulerTaskDefinition) => {
        ensureApiSuccess(await upsertSchedulerTask(task));
      },
      removeTask: async (taskId: string) => {
        ensureApiSuccess(await removeSchedulerTask(taskId));
      },
      runNow: async (taskId: string) => {
        ensureApiSuccess(await runSchedulerTaskNow(taskId));
      },
      listTasks: async () => ensureApiArray(await listSchedulerTasks()),
      listRuns: async (taskId?: string) =>
        ensureApiArray(await listSchedulerRuns(taskId)),
    }),
    [events],
  );
}
