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
import { approveSshKnownHost } from "@services/api/ssh-known-hosts";
import { openTerminalSession } from "@services/api/terminal-sessions";
import { parseUnknownSshHostKeyError } from "@models/runtime/ssh-host-key-errors";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { estimateInitialTerminalSize, normalizeWorkspaceRemotePath } from "@models/workspace/workspace-page-model";
import { hasWorkspaceProtocolCapability, isDesktopProtocol, isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { useTerminal } from "@hooks/terminal/use-terminal";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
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
      nodeName: isEnglish ? "New Connection" : "\u65b0\u5efa\u8fde\u63a5",
      nodeIp: "",
      kind: "launcher",
      status: "idle",
      errorMessage: null,
      search: createTerminalSearchState(),
      commandHistory: [],
      uiPaused: false,
      viewerAttached: false,
    }),
    [isEnglish],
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
      createLauncherTab(true);
      return;
    }
    if (
      activeTerminalId === null ||
      !terminals.some((terminal) => terminal.id === activeTerminalId)
    ) {
      setActiveTerminalId(terminals[0]!.id);
    }
  }, [activeTerminalId, createLauncherTab, setActiveTerminalId, terminals]);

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
        const connection = await getConnection(nodeId);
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
            const launch = await openRuntimeConnection(nodeId, {
              profile: resolveDesktopPerformanceProfile({
                desktopQuality,
                desktopColorDepth,
                lowPerfMode,
              }),
              targetFps: resolveEffectiveDesktopFps({
                desktopFPS,
                lowPerfMode,
              }),
            });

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
            ? "This protocol is not implemented in workspace runtime."
            : "\u5f53\u524d\u534f\u8bae\u6682\u672a\u63a5\u5165\u5de5\u4f5c\u533a\u8fd0\u884c\u65f6\u3002";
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
              ).then((session) => session.sessionId);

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
            title: isEnglish ? "Trust SSH Host Key" : "信任 SSH 主机密钥",
            message: isEnglish
              ? `SSH host key for ${unknownHostKey.host}:${unknownHostKey.port} is not trusted yet.\n\nType: ${unknownHostKey.keyType}\nFingerprint: ${unknownHostKey.fingerprintSha256}\n\nTrust this fingerprint and retry the connection?`
              : `SSH \u4e3b\u673a ${unknownHostKey.host}:${unknownHostKey.port} \u7684\u4e3b\u673a\u5bc6\u94a5\u5c1a\u672a\u4fe1\u4efb\u3002\n\n\u7c7b\u578b: ${unknownHostKey.keyType}\n\u6307\u7eb9: ${unknownHostKey.fingerprintSha256}\n\n\u8981\u4fe1\u4efb\u8fd9\u4e2a\u6307\u7eb9\u5e76\u91cd\u65b0\u8fde\u63a5\u5417\uff1f`,
            confirmText: isEnglish ? "Trust & Retry" : "信任并重试",
            cancelText: isEnglish ? "Cancel" : "取消",
          });
          if (!confirmed) {
            throw new Error(
              isEnglish
                ? "SSH connection canceled because the host key was not trusted."
                : "SSH \u8fde\u63a5\u5df2\u53d6\u6d88\uff0c\u56e0\u4e3a\u8be5\u4e3b\u673a\u5bc6\u94a5\u5c1a\u672a\u88ab\u4fe1\u4efb\u3002",
            );
          }

          await approveSshKnownHost(unknownHostKey);
          toast.success(
            isEnglish
              ? "SSH host key trusted. Reconnecting..."
              : "SSH \u4e3b\u673a\u5bc6\u94a5\u5df2\u4fe1\u4efb\uff0c\u6b63\u5728\u91cd\u65b0\u8fde\u63a5\u3002",
          );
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
        void recordConnectionHistory(nodeId).catch(() => undefined);
      } catch (error) {
        const rawMessage =
          error instanceof Error
            ? error.message
            : isEnglish
              ? "Terminal connect failed"
              : "\u7ec8\u7aef\u8fde\u63a5\u5931\u8d25";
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
          await closeRuntimeSession(terminal.runtimeSessionId);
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
          throw new Error(
            isEnglish ? "Desktop runtime is not ready." : "\u684c\u9762\u8fd0\u884c\u65f6\u5c1a\u672a\u5c31\u7eea\u3002",
          );
        }
        await reconnectRuntimeSession(terminal.runtimeSessionId);
        return terminal.runtimeSessionId;
      }

      const terminalSessionId = getWorkspaceTerminalSessionId(terminal);
      if (!terminalSessionId) {
        throw new Error(
          isEnglish ? "Shell session is not ready." : "\u7ec8\u7aef\u4f1a\u8bdd\u5c1a\u672a\u5c31\u7eea\u3002",
        );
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
