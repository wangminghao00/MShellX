"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import { useConfigStore } from "@stores/config/use-config-store";

type WindowMode = "desktop" | "workspaceDetached" | "main";
const MAIN_WINDOW_TITLE = "MShellX";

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

function shouldRestoreDesktopRoute(params: {
  pathname: string | null | undefined;
  searchConnectionId: string | null;
  searchProtocol: string | null;
  context: {
    connectionId: string;
    protocol: "rdp" | "vnc";
  };
}) {
  const {
    pathname,
    searchConnectionId,
    searchProtocol,
    context,
  } = params;
  const currentPathProtocol = readDesktopPathProtocol(pathname);
  const currentQueryProtocol = parseDesktopProtocol(searchProtocol);
  const currentConnectionId = searchConnectionId?.trim() ?? "";

  return (
    currentPathProtocol !== context.protocol ||
    currentQueryProtocol !== context.protocol ||
    currentConnectionId !== context.connectionId
  );
}

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type AppShellChromeProps = {
  children: React.ReactNode;
};

const DetachedWorkspaceScreen = dynamic(
  () => import("@views/workspace/workspace-screen"),
  {
    ssr: false,
    loading: () => (
      <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground" />
    ),
  },
);

const TitleBar = dynamic(
  () => import("@components/layout/title-bar").then((mod) => mod.TitleBar),
  {
    ssr: false,
    loading: () => null,
  },
);

const NotifyHost = dynamic(
  () => import("@components/ui/notify").then((mod) => mod.NotifyHost),
  {
    ssr: false,
    loading: () => null,
  },
);

const WorkspaceDetachedHeader = dynamic(
  () => import("@components/workspace/workspace-detached-header").then((mod) => mod.WorkspaceDetachedHeader),
  {
    ssr: false,
    loading: () => null,
  },
);

const GlobalQuickPanel = dynamic(
  () => import("@components/layout/global-quick-panel").then((mod) => mod.GlobalQuickPanel),
  {
    ssr: false,
    loading: () => null,
  },
);

const GlobalAIAssistantEntry = dynamic(
  () => import("@components/ai/global-ai-assistant-entry").then((mod) => mod.GlobalAIAssistantEntry),
  {
    ssr: false,
    loading: () => null,
  },
);

type ShellFrameProps = {
  children: React.ReactNode;
};

function ShellFrame({ children }: ShellFrameProps) {
  return (
    <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground">
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </div>
  );
}

function DesktopShell({ children }: ShellFrameProps) {
  return (
    <ShellFrame>
      <div className="relative flex-1 overflow-hidden">
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </ShellFrame>
  );
}

function DetachedWorkspaceShell() {
  return (
    <ShellFrame>
      <WorkspaceDetachedHeader />
      <div className="relative flex-1 overflow-hidden">
        <div className="relative z-10 h-full">
          <DetachedWorkspaceScreen active />
        </div>
      </div>
    </ShellFrame>
  );
}

function MainShell({ children }: ShellFrameProps) {
  const aiAssistantEnabled = useConfigStore((state) => state.config.aiAssistantEnabled);

  return (
    <ShellFrame>
      <TitleBar />
      <div className="relative flex-1 overflow-hidden">
        <div className="relative z-10 h-full">{children}</div>
        <GlobalQuickPanel />
        {aiAssistantEnabled ? <GlobalAIAssistantEntry /> : null}
        <NotifyHost />
      </div>
    </ShellFrame>
  );
}

export function AppShellChrome({ children }: AppShellChromeProps) {
  const pathname = usePathname();
  const router = useRouter();
  const initializedRef = useRef(false);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [windowMode, setWindowMode] = useState<WindowMode>("main");
  const setLaunchContext = useWorkspaceLaunchStore((state) => state.setLaunchContext);
  const markReady = useWorkspaceLaunchStore((state) => state.markReady);
  const clearLaunchContext = useWorkspaceLaunchStore((state) => state.clearLaunchContext);
  const shouldPinMainWindowTitle = process.env.NODE_ENV === "production";

  useEffect(() => {
    if (initializedRef.current) {
      return;
    }
    initializedRef.current = true;

    let cancelled = false;

    const finishWithMode = (mode: WindowMode) => {
      if (cancelled) {
        return;
      }
      setWindowMode(mode);
      setBootstrapped(true);
    };

    if (!isTauriRuntime()) {
      clearLaunchContext();
      markReady();
      finishWithMode("main");
      return () => {
        cancelled = true;
      };
    }

    const initialPathname = window.location.pathname;
    const initialQuery = new URLSearchParams(window.location.search);
    const initialConnectionId = initialQuery.get("connectionId");
    const initialProtocol = initialQuery.get("protocol");

    void (async () => {
      const [
        { ensureApiSuccess },
        { getDesktopProcessLaunchContext },
        { getWorkspaceWindowLaunchContext },
      ] = await Promise.all([
        import("@services/client/tauri-client"),
        import("@services/api/desktop-process"),
        import("@services/api/workspace-windows"),
      ]);

      return Promise.all([
        getDesktopProcessLaunchContext().then(ensureApiSuccess).catch(() => null),
        getWorkspaceWindowLaunchContext().then(ensureApiSuccess).catch(() => null),
      ]);
    })()
      .then(([desktopContext, workspaceContext]) => {
        if (cancelled) {
          return;
        }

        if (desktopContext) {
          clearLaunchContext();
          markReady();
          if (
            shouldRestoreDesktopRoute({
              pathname: initialPathname,
              searchConnectionId: initialConnectionId,
              searchProtocol: initialProtocol,
              context: desktopContext,
            })
          ) {
            router.replace(buildDesktopRoute(desktopContext));
          }
          finishWithMode("desktop");
          return;
        }

        if (workspaceContext) {
          setLaunchContext(workspaceContext);
          markReady();
          if (initialPathname !== "/workspace") {
            router.replace("/workspace");
          }
          finishWithMode("workspaceDetached");
          return;
        }

        clearLaunchContext();
        markReady();
        finishWithMode("main");
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        clearLaunchContext();
        markReady();
        finishWithMode("main");
      });

    return () => {
      cancelled = true;
    };
  }, [clearLaunchContext, markReady, router, setLaunchContext]);

  useEffect(() => {
    if (
      !shouldPinMainWindowTitle ||
      !bootstrapped ||
      windowMode !== "main" ||
      typeof document === "undefined"
    ) {
      return;
    }

    document.title = MAIN_WINDOW_TITLE;
  }, [bootstrapped, pathname, shouldPinMainWindowTitle, windowMode]);

  if (!bootstrapped) {
    return (
      <div className="app-theme-scope app-shell-frame relative flex h-screen flex-col overflow-hidden text-foreground" />
    );
  }

  if (windowMode === "desktop") {
    return <DesktopShell>{children}</DesktopShell>;
  }

  if (windowMode === "workspaceDetached") {
    return <DetachedWorkspaceShell />;
  }

  return <MainShell>{children}</MainShell>;
}
