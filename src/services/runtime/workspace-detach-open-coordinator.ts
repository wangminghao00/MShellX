"use client";

import { ensureApiValue } from "@services/client/tauri-client";
import { spawnWorkspaceWindowProcess } from "@services/api/workspace-windows";
import type {
  WorkspaceWindowLaunchContext,
  WorkspaceWindowSpawnProcessResult,
} from "@models/workspace/workspace-window-intents";

const SPAWN_TIMEOUT_MS = 20_000;
let openQueue: Promise<void> = Promise.resolve();
const inFlightByKey = new Map<string, Promise<WorkspaceWindowSpawnProcessResult>>();

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timer);
        reject(error);
      });
  });
}

function enqueueSpawn(
  dedupeKey: string,
  run: () => Promise<WorkspaceWindowSpawnProcessResult>,
) {
  const existing = inFlightByKey.get(dedupeKey);
  if (existing) {
    return existing;
  }
  const scheduled = openQueue.then(run);
  const tracked = scheduled.finally(() => {
    inFlightByKey.delete(dedupeKey);
  });
  inFlightByKey.set(dedupeKey, tracked);
  openQueue = tracked.then(
    () => undefined,
    () => undefined,
  );
  return tracked;
}

export async function spawnDetachedWorkspaceWindow(params: {
  dedupeKey: string;
  launchContext: WorkspaceWindowLaunchContext;
  launchFailureMessage: string;
}) {
  const { dedupeKey, launchContext, launchFailureMessage } = params;
  if (typeof window === "undefined") {
    throw new Error("Window runtime is not available.");
  }
  if (!isTauriRuntime()) {
    throw new Error(launchFailureMessage);
  }
  return enqueueSpawn(dedupeKey, async () => {
    const response = await withTimeout(
      spawnWorkspaceWindowProcess({ launchContext }),
      SPAWN_TIMEOUT_MS,
      launchFailureMessage,
    );
    return ensureApiValue(response);
  });
}
