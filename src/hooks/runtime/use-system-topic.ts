"use client";

import { useState, useCallback } from "react";
import { useTauriEvent } from "@hooks/runtime/use-tauri-event";
import type { SystemTopic } from "@models/runtime/system-topics";

type UseSystemTopicOptions<T> = {
  enabled?: boolean;
  getMessageKey?: (payload: T) => string | number | null | undefined;
};

function getDefaultMessageKey(payload: unknown) {
  if (payload === null || payload === undefined) {
    return null;
  }
  if (typeof payload !== "object") {
    return payload;
  }

  const record = payload as Record<string, unknown>;
  for (const key of ["seq", "id", "createdAt", "timestamp", "updatedAt"]) {
    const value = record[key];
    if (typeof value === "string" || typeof value === "number") {
      return `${key}:${value}`;
    }
  }

  if (
    (typeof record.taskId === "string" || typeof record.taskId === "number") &&
    (typeof record.createdAt === "string" || typeof record.createdAt === "number")
  ) {
    return `task:${record.taskId}:${record.createdAt}`;
  }

  return null;
}

export function useSystemTopic<T = unknown>(
  topic: SystemTopic,
  options: UseSystemTopicOptions<T> = {},
) {
  const { enabled = true, getMessageKey } = options;
  const [messages, setMessages] = useState<T[]>([]);

  const handleMessage = useCallback((payload: T) => {
    setMessages((prev) => {
      const nextKey =
        getMessageKey?.(payload) ?? getDefaultMessageKey(payload);
      const previousKey =
        prev[0] === undefined
          ? null
          : getMessageKey?.(prev[0]) ?? getDefaultMessageKey(prev[0]);
      if (nextKey !== null && nextKey === previousKey) {
        return prev;
      }
      return [payload, ...prev].slice(0, 100);
    });
  }, [getMessageKey]);

  const { isConnected } = useTauriEvent<T>(topic, {
    onMessage: handleMessage,
    enabled,
  });

  return {
    messages,
    latest: messages[0] ?? null,
    isOpen: isConnected,
  };
}
