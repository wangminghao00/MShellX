"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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

function parseDesktopProtocol(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase();
  return normalized === "rdp" || normalized === "vnc" ? normalized : null;
}

function readDesktopPathProtocol(pathname: string | null | undefined) {
  const segments = (pathname ?? "").split("/");
  return parseDesktopProtocol(segments[2] ?? null);
}

function buildDesktopRoute(context: {
  connectionId: string;
  protocol: "rdp" | "vnc";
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

function shouldRestoreDesktopRoute(params: {
  pathname: string | null | undefined;
  desktopRoute: boolean;
  searchConnectionId: string | null;
  searchProtocol: string | null;
  context: {
    connectionId: string;
    protocol: "rdp" | "vnc";
  };
}) {
  const {
    pathname,
    desktopRoute,
    searchConnectionId,
    searchProtocol,
    context,
  } = params;
  if (!desktopRoute) {
    return true;
  }

  const currentPathProtocol = readDesktopPathProtocol(pathname);
  const currentQueryProtocol = parseDesktopProtocol(searchProtocol);
  const currentConnectionId = searchConnectionId?.trim() ?? "";

  return (
    currentPathProtocol !== context.protocol ||
    currentQueryProtocol !== context.protocol ||
    currentConnectionId !== context.connectionId
  );
}

type AppShellChromeProps = {
  children: React.ReactNode;
};

export function AppShellChrome({ children }: AppShellChromeProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [desktopBootstrapped, setDesktopBootstrapped] = useState(false);
  const desktopRoute = useMemo(() => isDesktopRoute(pathname), [pathname]);
  const desktopConnectionId = searchParams.get("connectionId");
  const desktopProtocol = searchParams.get("protocol");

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
        if (
          context &&
          shouldRestoreDesktopRoute({
            pathname,
            desktopRoute,
            searchConnectionId: desktopConnectionId,
            searchProtocol: desktopProtocol,
            context,
          })
        ) {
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
  }, [desktopConnectionId, desktopProtocol, desktopRoute, pathname, router]);

  if (!desktopBootstrapped) {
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
