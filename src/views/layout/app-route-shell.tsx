"use client";

import dynamic from "@utils/dynamic";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { usePathname } from "@hooks/app/app-navigation";
import { useConfigStore } from "@stores/config/use-config-store";
import { cn } from "@utils/cn";

type BasicScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

type SettingsScreenProps = BasicScreenProps & {
  pathname: string;
};

const HomeScreen = dynamic<BasicScreenProps>(
  () => import("@views/home/home-screen"),
  { ssr: false },
);
const WorkspaceScreen = dynamic<BasicScreenProps>(
  () => import("@views/workspace/workspace-screen"),
  { ssr: false },
);
const ConnectionsScreen = dynamic<BasicScreenProps>(
  () => import("@views/connections/connections-screen"),
  { ssr: false },
);
const TasksScreen = dynamic<BasicScreenProps>(
  () => import("@views/tasks/tasks-screen"),
  { ssr: false },
);
const ScriptsScreen = dynamic<BasicScreenProps>(
  () => import("@views/scripts/scripts-screen"),
  { ssr: false },
);
const HelpScreen = dynamic<BasicScreenProps>(
  () => import("@views/help/help-screen"),
  { ssr: false },
);
const SettingsRootScreen = dynamic<SettingsScreenProps>(
  () => import("@views/settings/settings-root-screen"),
  { ssr: false },
);

type PrimaryPageKey =
  | "home"
  | "workspace"
  | "connections"
  | "tasks"
  | "scripts"
  | "help"
  | "settings";

type AppRouteShellProps = {
  children: React.ReactNode;
};

type RouteShellCache = {
  lastActiveKey: PrimaryPageKey | null;
  mountedKeys: PrimaryPageKey[];
  activatedKeys: PrimaryPageKey[];
  nonPinnedLruKeys: PrimaryPageKey[];
};

declare global {
  interface Window {
    __MSHELLX_PAGE_SHELL__?: {
      activeKey: PrimaryPageKey | "external";
      mountedKeys: PrimaryPageKey[];
      activatedKeys: PrimaryPageKey[];
    };
  }
}

const PINNED_PAGE_KEYS: PrimaryPageKey[] = ["workspace", "connections"];
const NON_PINNED_PAGE_LIMIT = 2;
const PAGE_RENDER_ORDER: PrimaryPageKey[] = [
  "workspace",
  "connections",
  "settings",
  "tasks",
  "scripts",
  "help",
  "home",
];

function resolvePrimaryPageKey(pathname: string): PrimaryPageKey | null {
  if (pathname === "/" || pathname === "/home") return "home";
  if (pathname === "/workspace") return "workspace";
  if (pathname === "/connections") return "connections";
  if (pathname === "/tasks") return "tasks";
  if (pathname === "/scripts") return "scripts";
  if (pathname === "/help") return "help";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings";
  return null;
}

function isPinnedPageKey(key: PrimaryPageKey) {
  return PINNED_PAGE_KEYS.includes(key);
}

function getInitialMountedKeys(activeKey: PrimaryPageKey | null) {
  const next = new Set<PrimaryPageKey>(PINNED_PAGE_KEYS);
  if (activeKey) {
    next.add(activeKey);
    if (PINNED_PAGE_KEYS.includes(activeKey)) {
      next.add("settings");
    }
  }
  return Array.from(next);
}

function createRouteShellCache(activeKey: PrimaryPageKey | null): RouteShellCache {
  const mountedKeys = getInitialMountedKeys(activeKey);

  return {
    lastActiveKey: activeKey,
    mountedKeys,
    activatedKeys: activeKey ? [activeKey] : [],
    nonPinnedLruKeys: mountedKeys.filter((key) => !isPinnedPageKey(key)),
  };
}

function syncRouteShellCache(
  cache: RouteShellCache,
  activeKey: PrimaryPageKey | null,
): RouteShellCache {
  if (cache.lastActiveKey === activeKey) {
    return cache;
  }

  if (!activeKey) {
    return {
      ...cache,
      lastActiveKey: activeKey,
    };
  }

  const activatedKeys = cache.activatedKeys.includes(activeKey)
    ? cache.activatedKeys
    : [...cache.activatedKeys, activeKey];

  const nonPinnedLruKeys = isPinnedPageKey(activeKey)
    ? cache.nonPinnedLruKeys
    : [...cache.nonPinnedLruKeys.filter((key) => key !== activeKey), activeKey].slice(
        -NON_PINNED_PAGE_LIMIT,
      );

  return {
    lastActiveKey: activeKey,
    activatedKeys,
    nonPinnedLruKeys,
    mountedKeys: Array.from(
      new Set<PrimaryPageKey>([...PINNED_PAGE_KEYS, ...nonPinnedLruKeys]),
    ),
  };
}

function createRouteShellStore() {
  let snapshot = createRouteShellCache(null);
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync(activeKey: PrimaryPageKey | null) {
      const nextSnapshot = syncRouteShellCache(snapshot, activeKey);
      if (nextSnapshot === snapshot) {
        return;
      }
      snapshot = nextSnapshot;
      listeners.forEach((listener) => listener());
    },
  };
}

const routeShellStore = createRouteShellStore();

function PagePreloadPlaceholder() {
  return <div className="h-full min-h-0 bg-transparent" data-page-shell="preloaded" />;
}

export function AppRouteShell({ children }: AppRouteShellProps) {
  const pathname = usePathname() ?? "/";
  const activeKey = resolvePrimaryPageKey(pathname);
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const storeSnapshot = useSyncExternalStore(
    routeShellStore.subscribe,
    routeShellStore.getSnapshot,
    routeShellStore.getSnapshot,
  );
  const { mountedKeys, activatedKeys } = useMemo(
    () =>
      lowPerfMode
        ? {
            mountedKeys: activeKey ? [activeKey] : [],
            activatedKeys: activeKey ? [activeKey] : [],
          }
        : syncRouteShellCache(storeSnapshot, activeKey),
    [activeKey, lowPerfMode, storeSnapshot],
  );
  const supportedRoute = activeKey !== null;

  useEffect(() => {
    if (lowPerfMode) {
      return;
    }
    routeShellStore.sync(activeKey);
  }, [activeKey, lowPerfMode]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-app-primary-page",
      activeKey ?? "external",
    );
    if (process.env.NODE_ENV === "development") {
      window.__MSHELLX_PAGE_SHELL__ = {
        activeKey: activeKey ?? "external",
        mountedKeys,
        activatedKeys,
      };
    }

    return () => {
      document.documentElement.removeAttribute("data-app-primary-page");
    };
  }, [activatedKeys, activeKey, mountedKeys]);

  const renderedPages = useMemo(
    () => ({
      home: (
        <HomeScreen
          active={activeKey === "home"}
          preloaded={mountedKeys.includes("home") && !activatedKeys.includes("home")}
        />
      ),
      workspace: (
        <WorkspaceScreen
          active={activeKey === "workspace"}
          preloaded={
            mountedKeys.includes("workspace") &&
            !activatedKeys.includes("workspace")
          }
        />
      ),
      connections: (
        <ConnectionsScreen
          active={activeKey === "connections"}
          preloaded={
            mountedKeys.includes("connections") &&
            !activatedKeys.includes("connections")
          }
        />
      ),
      tasks: (
        <TasksScreen
          active={activeKey === "tasks"}
          preloaded={mountedKeys.includes("tasks") && !activatedKeys.includes("tasks")}
        />
      ),
      scripts: (
        <ScriptsScreen
          active={activeKey === "scripts"}
          preloaded={
            mountedKeys.includes("scripts") && !activatedKeys.includes("scripts")
          }
        />
      ),
      help: (
        <HelpScreen
          active={activeKey === "help"}
          preloaded={mountedKeys.includes("help") && !activatedKeys.includes("help")}
        />
      ),
      settings: (
        <SettingsRootScreen
          pathname={pathname}
          active={activeKey === "settings"}
          preloaded={
            mountedKeys.includes("settings") && !activatedKeys.includes("settings")
          }
        />
      ),
    }),
    [activatedKeys, activeKey, mountedKeys, pathname],
  );

  return (
    <div className="relative h-full min-h-0">
      {PAGE_RENDER_ORDER.map((key) => {
        if (!mountedKeys.includes(key)) {
          return null;
        }

        return (
          <div
            key={key}
            className={cn(
              "absolute inset-0 min-h-0",
              activeKey === key ? "block" : "hidden",
            )}
            aria-hidden={activeKey === key ? undefined : true}
          >
            {activatedKeys.includes(key) ? renderedPages[key] : <PagePreloadPlaceholder />}
          </div>
        );
      })}

      {!supportedRoute ? (
        <div className="relative z-10 h-full min-h-0">{children}</div>
      ) : null}
    </div>
  );
}


