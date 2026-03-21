"use client";

import type { DesktopProtocol } from "@services/api/desktop-sessions";
import { closeRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess } from "@services/client/tauri-client";

type OpenStandaloneDesktopSessionParams = {
  sessionId: string;
  protocol: DesktopProtocol;
  connectionId: string;
  title: string;
  isEnglish: boolean;
  timeoutMs?: number;
  allowSameWindowFallback?: boolean;
};

function buildStandaloneDesktopSessionPath(params: {
  sessionId: string;
  protocol: DesktopProtocol;
  connectionId: string;
}) {
  return `/workspace/desktop?sessionId=${encodeURIComponent(params.sessionId)}&protocol=${encodeURIComponent(params.protocol)}&connectionId=${encodeURIComponent(params.connectionId)}`;
}

function sanitizeLabelPart(raw: string): string {
  const normalized = raw.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-");
  if (normalized.length === 0) {
    return "session";
  }
  return normalized.replace(/^-+|-+$/g, "") || "session";
}

function resolveStandaloneDesktopSessionUrl(path: string): string {
  if (typeof window === "undefined") {
    return path;
  }
  try {
    return new URL(path, window.location.origin).toString();
  } catch {
    return path;
  }
}

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function debugStandalone(message: string, payload?: Record<string, unknown>) {
  if (process.env.NODE_ENV !== "development") {
    return;
  }
  const data = payload ? ` ${JSON.stringify(payload)}` : "";
  console.info(`[standalone-desktop] ${message}${data}`);
}

function openInCurrentWindow(url: string) {
  window.location.assign(url);
}

export async function openStandaloneDesktopSession({
  sessionId,
  protocol,
  connectionId,
  title,
  isEnglish,
  timeoutMs = 6000,
  allowSameWindowFallback = true,
}: OpenStandaloneDesktopSessionParams): Promise<void> {
  const path = buildStandaloneDesktopSessionPath({ sessionId, protocol, connectionId });
  const url = resolveStandaloneDesktopSessionUrl(path);
  if (typeof window === "undefined") {
    throw new Error("Window runtime is not available.");
  }

  if (!isTauriRuntime()) {
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    if (!opened) {
      if (allowSameWindowFallback) {
        openInCurrentWindow(path);
        return;
      }
      throw new Error(
        isEnglish
          ? "Failed to open standalone desktop session."
          : "打开独立桌面会话失败。",
      );
    }
    return;
  }

  let WebviewWindowCtor: (typeof import("@tauri-apps/api/webviewWindow"))["WebviewWindow"];
  try {
    ({ WebviewWindow: WebviewWindowCtor } = await import("@tauri-apps/api/webviewWindow"));
  } catch (error) {
    if (allowSameWindowFallback) {
      openInCurrentWindow(path);
      return;
    }
    throw error;
  }

  const safeConnectionId = sanitizeLabelPart(connectionId).slice(0, 24);
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const label = `desktop-${protocol}-${safeConnectionId}-${Date.now()}-${randomSuffix}`;
  const allowTauriSameWindowFallback = false;
  debugStandalone("create-start", { label, protocol, connectionId, url });
  const viewerWindow = new WebviewWindowCtor(label, {
    url,
    title,
    width: 1480,
    height: 980,
    minWidth: 980,
    minHeight: 680,
    center: true,
    focus: true,
    resizable: true,
    devtools: process.env.NODE_ENV !== "production",
  });

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      void (async () => {
        if (settled) return;
        const existing = await WebviewWindowCtor.getByLabel(label).catch(() => null);
        debugStandalone("create-timeout", {
          label,
          hasWindow: Boolean(existing),
          timeoutMs,
        });
        if (existing) {
          settled = true;
          window.clearTimeout(timeoutId);
          resolve();
          return;
        }
        if (allowTauriSameWindowFallback && allowSameWindowFallback) {
          settled = true;
          window.clearTimeout(timeoutId);
          openInCurrentWindow(path);
          resolve();
          return;
        }
        settled = true;
        reject(
          new Error(
            isEnglish
              ? "Standalone desktop session open timed out."
              : "独立桌面会话打开超时。",
          ),
        );
      })();
    }, timeoutMs);

    void viewerWindow.once("tauri://created", () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      debugStandalone("create-success", { label });
      resolve();
    });

    void viewerWindow.once("tauri://error", (event) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      debugStandalone("create-error", {
        label,
        payload: typeof event.payload === "string" ? event.payload : "<non-string>",
      });
      if (allowTauriSameWindowFallback && allowSameWindowFallback) {
        openInCurrentWindow(path);
        resolve();
        return;
      }
      reject(
        new Error(
          typeof event.payload === "string"
            ? event.payload
            : isEnglish
              ? "Failed to open standalone desktop session."
              : "打开独立桌面会话失败。",
        ),
      );
    });
  });
}

export async function openStandaloneDesktopSessionWithRollback(
  params: OpenStandaloneDesktopSessionParams,
): Promise<void> {
  try {
    await openStandaloneDesktopSession(params);
  } catch (error) {
    await closeRuntimeSession(params.sessionId).then(ensureApiSuccess).catch(() => undefined);
    throw error;
  }
}


