"use client";

import {
  spawnDesktopProcess,
  type DesktopProtocol,
} from "@services/api/desktop-process";
import { ensureApiSuccess } from "@services/client/tauri-client";

type OpenDesktopProcessParams = {
  connectionId: string;
  protocol: DesktopProtocol;
  preferredTitle?: string;
};

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function buildDesktopRoute(params: OpenDesktopProcessParams) {
  const query = new URLSearchParams({
    connectionId: params.connectionId,
    protocol: params.protocol,
  });
  return `/desktop/${params.protocol}?${query.toString()}`;
}

export async function openDesktopProcess(
  params: OpenDesktopProcessParams,
): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Window runtime is not available.");
  }

  if (!isTauriRuntime()) {
    const opened = window.open(
      buildDesktopRoute(params),
      "_blank",
      "noopener,noreferrer",
    );
    if (!opened) {
      throw new Error("Failed to open desktop window.");
    }
    return;
  }

  ensureApiSuccess(
    await spawnDesktopProcess({
      launchContext: {
        connectionId: params.connectionId,
        protocol: params.protocol,
        preferredTitle: params.preferredTitle ?? null,
      },
    }),
  );
}
