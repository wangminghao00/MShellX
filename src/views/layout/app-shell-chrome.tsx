"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { TitleBar } from "@components/layout/title-bar";
import { WorkspaceLaunchContextBridge } from "@components/layout/workspace-launch-context-bridge";
import { GlobalQuickPanel } from "@components/layout/global-quick-panel";
import { GlobalAIAssistantEntry } from "@components/ai/global-ai-assistant-entry";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { getDesktopProcessLaunchContext } from "@services/api/desktop-process";
import { AppRouteShell } from "./app-route-shell";

function isDesktopRoute(pathname: string | null | undefined) {
  return pathname?.startsWith("/desktop/") ?? false;
}

function buildDesktopRoute(context: {
  connectionId: string;
  protocol: "rdp" | "vnc" | "webrtc";
}) {
  const query = new URLSearchParams({
    connectionId: context.connectionId,
    protocol: context.protocol,
  });
  return `/desktop/${context.protocol}?${query.toString()}`;
}

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type AppShellChromeProps = {
  children: React.ReactNode;
};

export function AppShellChrome({ children }: AppShellChromeProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [desktopBootstrapped, setDesktopBootstrapped] = useState(false);
  const desktopRoute = useMemo(() => isDesktopRoute(pathname), [pathname]);

  useEffect(() => {
    let cancelled = false;

    if (!isTauriRuntime()) {
      queueMicrotask(() => {
        setDesktopBootstrapped(true);
      });
      return;
    }

    void getDesktopProcessLaunchContext()
      .then(ensureApiSuccess)
      .then((context) => {
        if (cancelled) {
          return;
        }
        if (context && !desktopRoute) {
          router.replace(buildDesktopRoute(context));
          return;
        }
        setDesktopBootstrapped(true);
      })
      .catch(() => {
        if (!cancelled) {
          setDesktopBootstrapped(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [desktopRoute, router]);

  if (!desktopBootstrapped && !desktopRoute) {
    return (
      <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground" />
    );
  }

  if (desktopRoute) {
    return (
      <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
        <div className="relative z-10 flex h-full flex-col">
          <div className="relative flex-1 overflow-hidden">
            <div className="relative z-10 h-full">{children}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <WorkspaceLaunchContextBridge />
      <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
        <div className="relative z-10 flex h-full flex-col">
          <TitleBar />
          <div className="relative flex-1 overflow-hidden">
            <div className="relative z-10 h-full">
              <AppRouteShell>{children}</AppRouteShell>
            </div>
            <GlobalQuickPanel />
            <GlobalAIAssistantEntry />
          </div>
        </div>
      </div>
    </>
  );
}
