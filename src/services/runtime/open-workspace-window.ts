"use client";

import { ensureApiValue } from "@services/client/tauri-client";
import { spawnWorkspaceWindowProcess } from "@services/api/workspace-windows";
import type { WorkspaceWindowLaunchContext } from "@models/workspace/workspace-window-intents";

type WorkspaceWindowDebugPayload = {
  source: string;
  message: string;
  href?: string;
  label?: string | null;
  data?: Record<string, unknown>;
};

let workspaceDebugListenerReady = false;

function debugWorkspaceWindow(
  message: string,
  payload?: Record<string, unknown>,
) {
  if (process.env.NODE_ENV !== "development") {
    return;
  }
  const suffix = payload ? ` ${JSON.stringify(payload)}` : "";
  console.info(`[workspace-window] ${message}${suffix}`);
}

async function ensureWorkspaceDebugMirror() {
  if (
    workspaceDebugListenerReady ||
    typeof window === "undefined" ||
    !("__TAURI_INTERNALS__" in window)
  ) {
    return;
  }
  workspaceDebugListenerReady = true;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen<WorkspaceWindowDebugPayload>(
      "mshellx://workspace-window-debug",
      (event) => {
        const payload = event.payload;
        const suffix = payload.data ? ` ${JSON.stringify(payload.data)}` : "";
        console.info(
          `[workspace-debug][${payload.source}] ${payload.message} label=${payload.label ?? "(unknown)"} href=${payload.href ?? "(unknown)"}${suffix}`,
        );
      },
    );
  } catch {
    workspaceDebugListenerReady = false;
  }
}

function resolveAppUrl(path: string) {
  if (typeof window === "undefined") {
    return path;
  }
  try {
    return new URL(path, window.location.origin).toString();
  } catch {
    return path;
  }
}

function buildWorkspaceConnectionUrl(connectionId: string) {
  return resolveAppUrl(`/workspace?connection=${encodeURIComponent(connectionId)}`);
}

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function spawnWorkspaceProcessCore(params: {
  launchContext: WorkspaceWindowLaunchContext;
  launchFailureMessage: string;
  browserFallbackUrl?: string;
  debugPayload: Record<string, unknown>;
}) {
  const {
    launchContext,
    launchFailureMessage,
    browserFallbackUrl,
    debugPayload,
  } = params;

  if (typeof window === "undefined") {
    throw new Error("Window runtime is not available.");
  }

  if (!isTauriRuntime()) {
    if (browserFallbackUrl) {
      const opened = window.open(browserFallbackUrl, "_blank", "noopener,noreferrer");
      if (opened) {
        return;
      }
    }
    throw new Error(
      launchFailureMessage,
    );
  }

  await ensureWorkspaceDebugMirror();
  debugWorkspaceWindow("spawn-start", {
    ...debugPayload,
    launchContext,
  });

  const result = ensureApiValue(
    await spawnWorkspaceWindowProcess({
      launchContext,
    }),
  );

  debugWorkspaceWindow("spawn-success", {
    ...debugPayload,
    launchContext,
    pid: result.pid ?? null,
  });
}

export async function spawnWorkspaceProcessForTransfer(params: {
  transferId: string;
  launchFailureMessage: string;
}) {
  await spawnWorkspaceProcessCore({
    launchContext: {
      kind: "transferExistingTerminal",
      transferId: params.transferId,
    },
    launchFailureMessage: params.launchFailureMessage,
    debugPayload: {
      transferId: params.transferId,
    },
  });
}

export async function spawnWorkspaceProcessForConnection(params: {
  connectionId: string;
  nodeName: string;
  nodeIp?: string | null;
  launchFailureMessage: string;
}) {
  await spawnWorkspaceProcessCore({
    launchContext: {
      kind: "openConnectionInNewProcess",
      connectionId: params.connectionId,
      nodeName: params.nodeName,
      nodeIp: params.nodeIp ?? null,
    },
    launchFailureMessage: params.launchFailureMessage,
    browserFallbackUrl: buildWorkspaceConnectionUrl(params.connectionId),
    debugPayload: {
      connectionId: params.connectionId,
      nodeName: params.nodeName,
      nodeIp: params.nodeIp ?? null,
    },
  });
}

