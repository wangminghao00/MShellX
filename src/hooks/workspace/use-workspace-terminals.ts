"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
} from "react";
import { toast } from "sonner";
import { useSSH } from "@hooks/runtime/use-ssh";
import {
  buildWorkspaceLegacyTerminalRequest,
  buildWorkspaceSshConnectOptions,
} from "@hooks/workspace/workspace-terminal-connect";
import { resolveDesktopPerformanceProfile, resolveEffectiveDesktopFps } from "@models/config";
import { humanizeConnectionError } from "@models/runtime/runtime-connect-errors";
import { getConnection, recordConnectionHistory } from "@services/api/connections";
import { closeRuntimeSession, openRuntimeConnection, reconnectRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { approveSshKnownHost } from "@services/api/ssh-known-hosts";
import { openTerminalSession } from "@services/api/terminal-sessions";
import { parseUnknownSshHostKeyError } from "@models/runtime/ssh-host-key-errors";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { estimateInitialTerminalSize, normalizeWorkspaceRemotePath } from "@models/workspace/workspace-page-model";
import { hasWorkspaceProtocolCapability, isDesktopProtocol, isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { useTerminal } from "@hooks/terminal/use-terminal";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import { useConfigStore } from "@stores/config/use-config-store";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { createTerminalSearchState } from "@models/workspace/workspace-terminal-search";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { openStandaloneDesktopSessionWithRollback } from "@services/runtime/open-standalone-desktop-session";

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

  const connectToTerminal = useCallback(
    async (
      nodeId: string,
      nodeName: string,
      nodeIp: string,
      options: { duplicate?: boolean } = {},
    ) => {
      let errorContext: {
        protocol?: "ssh" | "mosh" | "telnet" | "rlogin" | "serial" | "rdp" | "vnc";
        host?: string;
        port?: number;
      } | null = null;
      const duplicate = options.duplicate ?? false;
      const replaceLauncherId =
        !duplicate && activeTerminal?.kind === "launcher"
          ? activeTerminal.id
          : null;

      if (
        !duplicate &&
        replaceLauncherId === null &&
        connectingNodeIdsRef.current.has(nodeId)
      ) {
        const existing = terminals.find((item) => item.nodeId === nodeId);
        if (existing) {
          setActiveTerminalId(existing.id);
        }
        return;
      }

      if (!duplicate) {
        connectingNodeIdsRef.current.add(nodeId);
      }

      const terminalId = ensureTerminal(nodeId, nodeName, nodeIp, {
        reuseExisting: !duplicate && replaceLauncherId === null,
        replaceTabId: replaceLauncherId,
      });

      setTerminals((prev) =>
        prev.map((item) =>
          item.id === terminalId
            ? {
                ...item,
                status: "connecting",
                errorMessage: null,
                recoveryAttempts: duplicate ? (item.recoveryAttempts ?? 0) : 0,
                uiPaused: false,
                viewerAttached: false,
              }
            : item,
        ),
      );

      try {
        const connection = ensureApiValue(await getConnection(nodeId));
        if (connection.kind !== "config") {
          const message = t("workspace.connectionManager");
          setTerminals((prev) =>
            prev.map((item) =>
              item.id === terminalId
                ? { ...item, status: "error", errorMessage: message }
                : item,
            ),
          );
          toast.info(message);
          return;
        }
        errorContext = { protocol: connection.protocol, host: connection.host, port: connection.port };

        if (!isTerminalProtocol(connection.protocol)) {
          if (isDesktopProtocol(connection.protocol)) {
            const launch = ensureApiValue(await openRuntimeConnection(nodeId, {
              profile: resolveDesktopPerformanceProfile({
                desktopQuality,
                desktopColorDepth,
                lowPerfMode,
              }),
              targetFps: resolveEffectiveDesktopFps({
                desktopFPS,
                lowPerfMode,
              }),
            }));

            if (connection.protocol === "vnc") {
              await openStandaloneVncWindow({
                sessionId: launch.sessionId,
                connectionId: nodeId,
                title: launch.displayName,
              });

              setTerminals((prev) => {
                const next = prev.filter((item) => item.id !== terminalId);
                return next.length > 0 ? next : [buildLauncherTab(1)];
              });
              setActiveTerminalId(null);
              toast.success(
                isEnglish
                  ? `${launch.displayName} opened in standalone window.`
                  : `${launch.displayName} 已在独立窗口中打开。`,
              );
              return;
            }

            setTerminals((prev) =>
              prev.map((item) =>
                item.id === terminalId
                  ? {
                      ...item,
                      protocol: connection.protocol,
                      kind: "desktop",
                      runtimeSessionId: launch.sessionId,
                      terminalSessionId: undefined,
                      status: "connected",
                      errorMessage: null,
                      lastConnectedAt: Date.now(),
                      lastHealthCheckAt: Date.now(),
                      uiPaused: false,
                      viewerAttached: true,
                    }
                  : item,
              ),
            );
            toast.success(`${launch.displayName} opened.`);
            return;
          }

          const message = isEnglish
            ? t("workspaceTerminals.unsupportedWorkspaceProtocol")
            : t("workspaceTerminals.unsupportedWorkspaceProtocol");
          setTerminals((prev) =>
            prev.map((item) =>
              item.id === terminalId
                ? { ...item, status: "error", errorMessage: message }
                : item,
            ),
          );
          toast.info(message);
          return;
        }

        const protocol = connection.protocol;
        const openWorkspaceTerminal = () =>
          hasWorkspaceProtocolCapability(protocol, "sshConnect")
            ? connect(
                buildWorkspaceSshConnectOptions(
                  connection,
                  estimateInitialTerminalSize(
                    (outerContainerRef.current?.clientWidth ?? window.innerWidth) -
                      outerLeftWidth,
                    window.innerHeight,
                    fontSize,
                  ),
                ),
              )
            : openTerminalSession(
                buildWorkspaceLegacyTerminalRequest(connection),
              ).then((response) => ensureApiValue(response).sessionId);

        let terminalSessionId: string;
        try {
          terminalSessionId = await openWorkspaceTerminal();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const unknownHostKey = parseUnknownSshHostKeyError(message);
          if (!unknownHostKey || !connection.sshStrictHostKey) {
            throw error;
          }

          const confirmed = await confirm({
            title: t("workspaceTerminals.trustHostKeyTitle"),
            message: t("workspaceTerminals.trustHostKeyMessage", {
              host: unknownHostKey.host,
              port: unknownHostKey.port,
              keyType: unknownHostKey.keyType,
              fingerprint: unknownHostKey.fingerprintSha256,
            }),
            confirmText: t("workspaceTerminals.trustAndRetry"),
            cancelText: t("common.cancel"),
          });
          if (!confirmed) {
            throw new Error(
              t("workspaceTerminals.trustCanceled"),
            );
          }

          ensureApiSuccess(await approveSshKnownHost(unknownHostKey));
          toast.success(t("workspaceTerminals.trustedReconnect"));
          terminalSessionId = await openWorkspaceTerminal();
        }
        setTerminals((prev) =>
          prev.map((item) =>
            item.id === terminalId
              ? {
                  ...item,
                  protocol,
                  kind: "terminal",
                  terminalSessionId,
                  runtimeSessionId: undefined,
                  status: "connected",
                  errorMessage: null,
                  lastConnectedAt: Date.now(),
                  lastHealthCheckAt: Date.now(),
                  recoveryAttempts: 0,
                  uiPaused: false,
                  viewerAttached: false,
                }
              : item,
          ),
        );

        if (hasWorkspaceProtocolCapability(protocol, "workingDirectory")) {
          void refreshTerminalWorkingDirectory(terminalId, terminalSessionId).catch(
            () => undefined,
          );
        }
        toast.success(t("workspace.connectTo", { name: nodeName }));
        void recordConnectionHistory(nodeId).then(ensureApiSuccess).catch(() => undefined);
      } catch (error) {
        const rawMessage =
          error instanceof Error
            ? error.message
            : t("workspaceTerminals.terminalConnectFailed");
        const message = humanizeConnectionError(rawMessage, { isEnglish, protocol: errorContext?.protocol, host: errorContext?.host, port: errorContext?.port });
        setTerminals((prev) =>
          prev.map((item) =>
            item.id === terminalId
              ? {
                  ...item,
                  terminalSessionId: undefined,
                  runtimeSessionId: undefined,
                  status: "error",
                  errorMessage: message,
                  recoveryAttempts: (item.recoveryAttempts ?? 0) + 1,
                }
              : item,
          ),
        );
        toast.error(message);
      } finally {
        if (!duplicate) {
          connectingNodeIdsRef.current.delete(nodeId);
        }
      }
    },
    [
      activeTerminal,
      connect,
      ensureTerminal,
      fontSize,
      isEnglish,
      lowPerfMode,
      outerContainerRef,
      outerLeftWidth,
      refreshTerminalWorkingDirectory,
      setActiveTerminalId,
      setTerminals,
      t,
      terminals,
      desktopFPS,
      desktopQuality,
      desktopColorDepth,
      confirm,
      openStandaloneVncWindow,
      buildLauncherTab,
    ],
  );

  const disconnectWorkspaceSession = useCallback(
    async (terminal: TerminalTab) => {
      if (isDesktopProtocol(terminal.protocol)) {
        if (terminal.runtimeSessionId) {
          ensureApiSuccess(await closeRuntimeSession(terminal.runtimeSessionId));
        }
        return;
      }

      const terminalSessionId = getWorkspaceTerminalSessionId(terminal);
      if (terminalSessionId && isTerminalProtocol(terminal.protocol)) {
        await disconnect(terminalSessionId);
      }
    },
    [disconnect],
  );

  const reconnectWorkspaceSession = useCallback(
    async (terminal: TerminalTab) => {
      if (isDesktopProtocol(terminal.protocol)) {
        if (!terminal.runtimeSessionId) {
        throw new Error(t("workspaceTerminals.desktopRuntimeNotReady"));
        }
        ensureApiSuccess(await reconnectRuntimeSession(terminal.runtimeSessionId));
        return terminal.runtimeSessionId;
      }

      const terminalSessionId = getWorkspaceTerminalSessionId(terminal);
      if (!terminalSessionId) {
        throw new Error(t("workspaceTerminals.shellSessionNotReady"));
      }
      return reconnect(terminalSessionId);
    },
    [isEnglish, reconnect],
  );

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






