"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from "react";
import { useSSH } from "@hooks/runtime/use-ssh";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { normalizeWorkspaceRemotePath } from "@models/workspace/workspace-page-model";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { useTerminal } from "@hooks/terminal/use-terminal";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import { useConfigStore } from "@stores/config/use-config-store";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { createTerminalSearchState } from "@models/workspace/workspace-terminal-search";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { openStandaloneDesktopSessionWithRollback } from "@services/runtime/open-standalone-desktop-session";
import { useWorkspaceTerminalConnection } from "./use-workspace-terminal-connection";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceTerminalsArgs = {
  fontSize: number;
  isEnglish: boolean;
  outerContainerRef: MutableRefObject<HTMLDivElement | null>;
  outerLeftWidth: number;
  t: (key: string, params?: Record<string, string | number>) => string;
};

export function useWorkspaceTerminals({
  fontSize,
  isEnglish,
  outerContainerRef,
  outerLeftWidth,
  t,
}: UseWorkspaceTerminalsArgs) {
  const { connect, exec } = useSSH();
  const { disconnect, reconnect } = useTerminal();
  const { confirm } = useAppDialog();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const desktopFPS = useConfigStore((state) => state.config.desktopFPS);
  const desktopQuality = useConfigStore((state) => state.config.desktopQuality);
  const desktopColorDepth = useConfigStore((state) => state.config.desktopColorDepth);
  const terminals = useWorkspaceStore(
    (state) => state.terminals as TerminalTab[],
  );
  const setTerminals = useWorkspaceStore((state) => state.setTerminals);
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);
  const setActiveTerminalId = useWorkspaceStore(
    (state) => state.setActiveTerminalId,
  );
  const connectingNodeIdsRef = useRef<Set<string>>(new Set());
  const launchReady = useWorkspaceLaunchStore((state) => state.ready);
  const pendingLaunchContext = useWorkspaceLaunchStore(
    (state) => state.ready && !state.consumed && state.context !== null,
  );

  const activeTerminal = useMemo(() => {
    if (activeTerminalId !== null) {
      return (
        terminals.find((terminal) => terminal.id === activeTerminalId) ??
        terminals[0] ??
        null
      );
    }
    return terminals[0] ?? null;
  }, [activeTerminalId, terminals]);

  const activeMonitorSessionId = useMemo(
    () =>
      hasWorkspaceProtocolCapability(activeTerminal?.protocol, "monitor")
        ? (getWorkspaceTerminalSessionId(activeTerminal) ?? undefined)
        : undefined,
    [activeTerminal],
  );

  const buildLauncherTab = useCallback(
    (id: number): TerminalTab => ({
      id,
      nodeId: `launcher-${id}`,
      nodeName: t("workspaceTerminals.newConnection"),
      nodeIp: "",
      kind: "launcher",
      status: "idle",
      errorMessage: null,
      search: createTerminalSearchState(),
      commandHistory: [],
      uiPaused: false,
      viewerAttached: false,
    }),
    [t],
  );

  const createLauncherTab = useCallback(
    (activate = true) => {
      let nextTabId = 1;
      setTerminals((prev) => {
        nextTabId =
          prev.length > 0 ? Math.max(...prev.map((item) => item.id)) + 1 : 1;
        return [...prev, buildLauncherTab(nextTabId)];
      });
      if (activate) {
        setActiveTerminalId(nextTabId);
      }
      return nextTabId;
    },
    [buildLauncherTab, setActiveTerminalId, setTerminals],
  );

  useEffect(() => {
    if (terminals.length === 0) {
      if (!launchReady || pendingLaunchContext) {
        return;
      }
      createLauncherTab(true);
      return;
    }
    if (
      activeTerminalId === null ||
      !terminals.some((terminal) => terminal.id === activeTerminalId)
    ) {
      setActiveTerminalId(terminals[0]!.id);
    }
  }, [
    activeTerminalId,
    createLauncherTab,
    launchReady,
    pendingLaunchContext,
    setActiveTerminalId,
    terminals,
  ]);

  useEffect(() => {
    const hasLauncher = terminals.some((terminal) => terminal.kind === "launcher");
    const hasSessionTab = terminals.some((terminal) => terminal.kind !== "launcher");
    if (!hasLauncher || !hasSessionTab) {
      return;
    }

    let nextActiveId = activeTerminalId;
    setTerminals((prev) => {
      const next = prev.filter((terminal) => terminal.kind !== "launcher");
      if (next.length === prev.length) {
        return prev;
      }
      if (
        nextActiveId === null ||
        !next.some((terminal) => terminal.id === nextActiveId)
      ) {
        nextActiveId = next[0]?.id ?? null;
      }
      return next;
    });

    if (nextActiveId !== activeTerminalId) {
      setActiveTerminalId(nextActiveId);
    }
  }, [activeTerminalId, setActiveTerminalId, setTerminals, terminals]);

  const ensureTerminal = useCallback(
    (
      nodeId: string,
      nodeName: string,
      nodeIp: string,
      options: {
        reuseExisting?: boolean;
        replaceTabId?: number | null;
      } = {},
    ) => {
      let nextTabId = 1;
      setTerminals((prev) => {
        const replaceTarget =
          options.replaceTabId !== null && options.replaceTabId !== undefined
            ? prev.find(
                (item) =>
                  item.id === options.replaceTabId && item.kind === "launcher",
              ) ?? null
            : null;

        if (replaceTarget) {
          nextTabId = replaceTarget.id;
          return prev.map((item) =>
            item.id === replaceTarget.id
              ? {
                  ...item,
                  nodeId,
                  nodeName,
                  nodeIp,
                  protocol: undefined,
                  kind: "terminal",
                  terminalSessionId: undefined,
                  runtimeSessionId: undefined,
                  status: "idle",
                  errorMessage: null,
                  cwdPath: undefined,
                  homePath: undefined,
                  lastHealthCheckAt: undefined,
                  lastConnectedAt: undefined,
                  recoveryAttempts: 0,
                  search: item.search ?? createTerminalSearchState(),
                  commandHistory: item.commandHistory ?? [],
                  uiPaused: false,
                  viewerAttached: false,
                }
              : item,
          );
        }

        const existing = options.reuseExisting
          ? prev.find(
              (item) => item.kind !== "launcher" && item.nodeId === nodeId,
            )
          : null;
        if (existing) {
          nextTabId = existing.id;
          return prev.map((item) =>
            item.id === existing.id
              ? {
                  ...item,
                  nodeName,
                  nodeIp,
                  protocol: item.protocol,
                  kind: item.kind ?? "terminal",
                  status: item.status ?? "idle",
                  errorMessage: item.errorMessage ?? null,
                  search: item.search ?? createTerminalSearchState(),
                  commandHistory: item.commandHistory ?? [],
                  uiPaused: item.uiPaused ?? false,
                  viewerAttached: item.viewerAttached ?? false,
                }
              : item,
          );
        }

        nextTabId =
          prev.length > 0 ? Math.max(...prev.map((item) => item.id)) + 1 : 1;
        return [
          ...prev,
          {
            id: nextTabId,
            nodeId,
            nodeName,
            nodeIp,
            kind: "terminal",
            status: "idle",
            errorMessage: null,
            search: createTerminalSearchState(),
            commandHistory: [],
            uiPaused: false,
            viewerAttached: false,
          },
        ];
      });
      setActiveTerminalId(nextTabId);
      return nextTabId;
    },
    [setActiveTerminalId, setTerminals],
  );

  const refreshTerminalWorkingDirectory = useCallback(
    async (terminalId: number, sessionIdOverride?: string) => {
      const target = terminals.find((terminal) => terminal.id === terminalId);
      if (!target) {
        return;
      }
      if (
        !sessionIdOverride &&
        !hasWorkspaceProtocolCapability(target.protocol, "workingDirectory")
      ) {
        return;
      }

      const sessionId = sessionIdOverride ?? getWorkspaceTerminalSessionId(target);
      if (!sessionId) return;
      const output = await exec(sessionId, "pwd");
      const cwd = normalizeWorkspaceRemotePath(output.stdout.split(/\r?\n/)[0] ?? "/");
      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === terminalId
            ? {
                ...terminal,
                cwdPath: cwd,
                homePath: terminal.homePath ?? cwd,
              }
            : terminal,
        ),
      );
    },
    [exec, setTerminals, terminals],
  );

  const openStandaloneVncWindow = useCallback(
    async (payload: { sessionId: string; connectionId: string; title: string }) => {
      await openStandaloneDesktopSessionWithRollback({
        sessionId: payload.sessionId,
        protocol: "vnc",
        connectionId: payload.connectionId,
        title: payload.title,
        isEnglish,
      });
    },
    [isEnglish],
  );

  const {
    connectToTerminal,
    disconnectWorkspaceSession,
    reconnectWorkspaceSession,
  } = useWorkspaceTerminalConnection({
    activeTerminal,
    connect,
    disconnect,
    reconnect,
    connectPendingRef: connectingNodeIdsRef,
    fontSize,
    isEnglish,
    lowPerfMode,
    outerContainerRef,
    outerLeftWidth,
    desktopFPS,
    desktopQuality,
    desktopColorDepth,
    confirm,
    buildLauncherTab,
    ensureTerminal,
    refreshTerminalWorkingDirectory,
    setActiveTerminalId,
    setTerminals,
    terminals,
    t,
    openStandaloneVncWindow,
  });

  return {
    activeMonitorSessionId,
    activeTerminal,
    activeTerminalId,
    connectToTerminal,
    createLauncherTab,
    disconnectWorkspaceSession,
    ensureTerminal,
    reconnectWorkspaceSession,
    refreshTerminalWorkingDirectory,
    setActiveTerminalId,
    setTerminals,
    terminals,
    openStandaloneVncWindow,
  };
}






