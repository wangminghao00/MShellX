"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@components/ui/button";
import { WorkspaceDesktopView } from "@components/workspace/workspace-desktop-view";
import { VncStandaloneSessionView } from "@components/vnc/vnc-standalone-session-view";
import { useI18n } from "@hooks/app/use-i18n";
import { closeRuntimeSession } from "@services/api/runtime-sessions";

type DesktopProtocol = "vnc" | "rdp";

function WorkspaceDesktopWindowContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isEnglish } = useI18n();
  const sessionId = searchParams.get("sessionId")?.trim() ?? "";
  const connectionId = searchParams.get("connectionId")?.trim() ?? null;
  const protocolParam = searchParams.get("protocol")?.trim().toLowerCase();
  const protocol: DesktopProtocol | null =
    protocolParam === "rdp" || protocolParam === "vnc" ? protocolParam : null;

  const releasingRef = useRef(false);
  const debugLifecycle = useCallback(
    (reason: string) => {
      if (process.env.NODE_ENV !== "development") {
        return;
      }
      console.info(
        `[desktop-window] ${reason} ${JSON.stringify({ protocol, sessionId, connectionId })}`,
      );
    },
    [connectionId, protocol, sessionId],
  );

  const releaseSession = useCallback(async () => {
    if (!sessionId || protocol !== "vnc" || releasingRef.current) {
      return;
    }
    releasingRef.current = true;
    debugLifecycle("release-session");
    await closeRuntimeSession(sessionId).catch(() => undefined);
  }, [debugLifecycle, protocol, sessionId]);

  const title = useMemo(() => {
    if (!protocol || !sessionId) {
      return isEnglish ? "Desktop Session" : "桌面会话";
    }
    if (protocol === "vnc") {
      return isEnglish ? "VNC Session" : "VNC 会话";
    }
    return isEnglish ? "RDP Detached Viewer" : "RDP 独立查看器";
  }, [isEnglish, protocol, sessionId]);

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    if (!sessionId || protocol !== "vnc") {
      return;
    }

    if ("__TAURI_INTERNALS__" in window) {
      let disposed = false;
      let unlisten: (() => void) | null = null;
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(() => {
          if (disposed) {
            return;
          }
          debugLifecycle("tauri-close-requested");
          void releaseSession();
        }))
        .then((off) => {
          if (disposed) {
            off();
            return;
          }
          unlisten = off;
        })
        .catch(() => undefined);
      return () => {
        disposed = true;
        unlisten?.();
      };
    }

    const handleBeforeUnload = () => {
      debugLifecycle("beforeunload");
      void releaseSession();
    };
    const handlePageHide = () => {
      debugLifecycle("pagehide");
      void releaseSession();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [debugLifecycle, protocol, releaseSession, sessionId]);

  if (!protocol || !sessionId) {
    return (
      <main className="workspace-shell flex min-h-screen items-center justify-center bg-[var(--app-page-bg)] px-6 py-8 text-[color:var(--theme-text-primary)]">
        <div className="app-surface-card-strong w-full max-w-lg rounded-[28px] p-6">
          <div className="text-sm font-semibold uppercase tracking-[0.24em] text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]">
            {isEnglish ? "Desktop Session" : "桌面会话"}
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
            {isEnglish ? "Session parameters are missing" : "缺少会话参数"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {isEnglish
              ? "Open this page from a runtime session so the session parameters are passed to this window."
              : "请从运行时会话入口打开该页面，以便将会话参数传入窗口。"}
          </p>
          <div className="mt-5 flex gap-2">
            <Button type="button" className="rounded-full px-4" onClick={() => router.push("/workspace")}>
              {isEnglish ? "Open Workspace" : "打开工作区"}
            </Button>
            <Button type="button" variant="ghost" className="rounded-full px-4" onClick={() => window.close()}>
              {isEnglish ? "Close Window" : "关闭窗口"}
            </Button>
          </div>
        </div>
      </main>
    );
  }

  if (protocol === "vnc") {
    return (
      <main className="h-screen overflow-hidden bg-[var(--app-page-bg)] text-[color:var(--theme-text-primary)]">
        <header className="flex items-center gap-3 border-b border-[color:var(--theme-border-primary)] px-4 py-2">
          <div className="text-sm font-medium">{isEnglish ? "VNC Session Window" : "VNC 会话窗口"}</div>
          {connectionId ? (
            <div className="rounded-full border border-[color:var(--theme-border-primary)] px-3 py-1 text-xs text-[color:var(--theme-text-secondary)]">
              {connectionId}
            </div>
          ) : null}
          <div className="ml-auto rounded-full border border-[color:var(--theme-border-primary)] px-3 py-1 text-xs text-[color:var(--theme-text-secondary)]">
            {sessionId}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-full px-3"
            onClick={() => {
              void releaseSession().finally(() => window.close());
            }}
          >
            {isEnglish ? "Close" : "关闭"}
          </Button>
        </header>
        <div className="h-[calc(100vh-49px)]">
          <VncStandaloneSessionView
            sessionId={sessionId}
            connectionId={connectionId}
            isEnglish={isEnglish}
            onSessionClosed={() => {
              void releaseSession().finally(() => window.close());
            }}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="workspace-shell h-screen overflow-hidden bg-[var(--app-page-bg)] text-[color:var(--theme-text-primary)]">
      <div className="flex h-full flex-col p-3">
        <div className="app-surface-card-strong mb-3 flex items-center gap-3 rounded-[24px] px-4 py-3">
          <div>
            <div className="text-[11px] uppercase tracking-[0.22em] text-[color:color-mix(in_srgb,var(--theme-accent-primary)_72%,var(--theme-accent-secondary)_28%)]">
              {isEnglish ? "Detached Viewer" : "独立查看器"}
            </div>
            <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
              {isEnglish ? "RDP Compatibility Window" : "RDP 兼容窗口"}
            </div>
          </div>
          <div className="rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
            {sessionId}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto rounded-full px-3"
            onClick={() => window.close()}
          >
            {isEnglish ? "Close" : "关闭"}
          </Button>
        </div>
        <div className="app-surface-card-strong min-h-0 flex-1 overflow-hidden rounded-[28px]">
          <WorkspaceDesktopView sessionId={sessionId} protocol={protocol} isEnglish={isEnglish} />
        </div>
      </div>
    </main>
  );
}

export default function WorkspaceDesktopWindowPage() {
  return (
    <Suspense fallback={null}>
      <WorkspaceDesktopWindowContent />
    </Suspense>
  );
}
