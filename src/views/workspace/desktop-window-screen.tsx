"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { useAppNavigate, useAppSearchParams } from "@hooks/app/router-navigation";
import { Button } from "@components/ui/button";
import { WorkspaceDesktopView } from "@components/workspace/workspace-desktop-view";
import { VncStandaloneSessionView } from "@components/vnc/vnc-standalone-session-view";
import { useI18n } from "@hooks/app/use-i18n";
import { closeRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess } from "@services/client/tauri-client";

type DesktopProtocol = "vnc" | "rdp";

function WorkspaceDesktopWindowContent() {
  const router = useAppNavigate();
  const searchParams = useAppSearchParams();
  const { t, locale } = useI18n();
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
    await closeRuntimeSession(sessionId).then(ensureApiSuccess).catch(() => undefined);
  }, [debugLifecycle, protocol, sessionId]);

  const title = useMemo(() => {
    if (!protocol || !sessionId) {
      return t("workspaceDesktop.titleDefault");
    }
    if (protocol === "vnc") {
      return t("workspaceDesktop.titleVnc");
    }
    return t("workspaceDesktop.titleRdp");
  }, [protocol, sessionId, t]);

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
            {t("workspaceDesktop.titleDefault")}
          </div>
          <h1 className="mt-3 text-2xl font-semibold text-[color:var(--theme-text-primary)]">
            {t("workspaceDesktop.missingTitle")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[color:var(--theme-text-secondary)]">
            {t("workspaceDesktop.missingDesc")}
          </p>
          <div className="mt-5 flex gap-2">
            <Button type="button" className="rounded-full px-4" onClick={() => router.push("/workspace")}>
              {t("workspaceDesktop.openWorkspace")}
            </Button>
            <Button type="button" variant="ghost" className="rounded-full px-4" onClick={() => window.close()}>
              {t("workspaceDesktop.closeWindow")}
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
          <div className="text-sm font-medium">{t("workspaceDesktop.vncWindow")}</div>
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
            {t("workspaceDesktop.close")}
          </Button>
        </header>
        <div className="h-[calc(100vh-49px)]">
          <VncStandaloneSessionView
            sessionId={sessionId}
            connectionId={connectionId}
            isEnglish={locale === "en-US"}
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
              {t("workspaceDesktop.detachedViewer")}
            </div>
            <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
              {t("workspaceDesktop.rdpCompatibilityWindow")}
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
            {t("workspaceDesktop.close")}
          </Button>
        </div>
        <div className="app-surface-card-strong min-h-0 flex-1 overflow-hidden rounded-[28px]">
          <WorkspaceDesktopView sessionId={sessionId} protocol={protocol} isEnglish={locale === "en-US"} />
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




