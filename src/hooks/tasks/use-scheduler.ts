"use client";

import { useEffect, useMemo, useState } from "react";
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
import {
  appWebSocketClient,
  type SocketConnectionState,
} from "@services/client/app-websocket-client";
import { useDocumentVisibility } from "@hooks/app/use-document-visibility";

export type { SchedulerTaskDefinition, SchedulerTaskEvent };

const SCHEDULER_RUNS_POLL_INTERVAL_MS = 3000;
const MAX_SCHEDULER_EVENTS = 50;

function getSchedulerEventKey(event: SchedulerTaskEvent) {
  return `${event.taskId}:${event.createdAt}:${event.status}:${event.message}`;
}

function normalizeSchedulerEvents(events: SchedulerTaskEvent[]) {
  const seen = new Set<string>();
  const next: SchedulerTaskEvent[] = [];

  for (const event of events) {
    const key = getSchedulerEventKey(event);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    next.push(event);
  }

  next.sort((left, right) => right.createdAt - left.createdAt);
  return next.slice(0, MAX_SCHEDULER_EVENTS);
}

type UseSchedulerOptions = {
  suspendWhenHidden?: boolean;
};

export function useScheduler(enabled = true, options: UseSchedulerOptions = {}) {
  const { suspendWhenHidden = true } = options;
  const isDocumentVisible = useDocumentVisibility(suspendWhenHidden);
  const schedulerActive = enabled && (!suspendWhenHidden || isDocumentVisible);
  const [events, setEvents] = useState<SchedulerTaskEvent[]>([]);
  const [socketState, setSocketState] = useState<SocketConnectionState>(() =>
    appWebSocketClient.getState(),
  );

  useEffect(() => {
    if (!schedulerActive) {
      return;
    }
    let disposed = false;
    const unsubscribe = appWebSocketClient.subscribeScheduler((message) => {
      if (disposed) return;
      setEvents((prev) => normalizeSchedulerEvents([message.event, ...prev]));
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [schedulerActive]);

  useEffect(() => {
    if (!schedulerActive) {
      return;
    }

    const unsubscribe = appWebSocketClient.subscribeState(setSocketState);
    return () => {
      unsubscribe();
    };
  }, [schedulerActive]);

  useEffect(() => {
    if (!schedulerActive) {
      return;
    }
    if (socketState === "open") {
      return;
    }

    let disposed = false;

    const refreshRuns = async () => {
      try {
        const next = ensureApiArray(await listSchedulerRuns());
        if (disposed) return;
        setEvents(normalizeSchedulerEvents(next));
      } catch {
        // Keep the latest in-memory events when polling fails.
      }
    };

    void refreshRuns();
    const timer = window.setInterval(() => {
      void refreshRuns();
    }, SCHEDULER_RUNS_POLL_INTERVAL_MS);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [schedulerActive, socketState]);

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
