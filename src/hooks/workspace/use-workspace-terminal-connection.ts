"use client";

import {
  type MutableRefObject,
  useCallback,
} from "react";
import { toast } from "sonner";
import { humanizeConnectionError } from "@models/runtime/runtime-connect-errors";
import { getConnection, recordConnectionHistory } from "@services/api/connections";
import {
  closeRuntimeSession,
  openRuntimeConnection,
  reconnectRuntimeSession,
} from "@services/api/runtime-sessions";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { approveSshKnownHost } from "@services/api/ssh-known-hosts";
import { openTerminalSession } from "@services/api/terminal-sessions";
import { parseUnknownSshHostKeyError } from "@models/runtime/ssh-host-key-errors";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import {
  estimateInitialTerminalSize,
} from "@models/workspace/workspace-page-model";
import {
  hasWorkspaceProtocolCapability,
  isDesktopProtocol,
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import {
  buildWorkspaceLegacyTerminalRequest,
  buildWorkspaceSshConnectOptions,
} from "./workspace-terminal-connect";
import {
  resolveDesktopPerformanceProfile,
  resolveEffectiveDesktopFps,
} from "@models/config";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceTerminalConnectionArgs = {
  activeTerminal: TerminalTab | null;
  connect: (
    options: ReturnType<typeof buildWorkspaceSshConnectOptions>,
  ) => Promise<string>;
  disconnect: (sessionId: string) => Promise<void>;
  reconnect: (sessionId: string) => Promise<string>;
  connectPendingRef: MutableRefObject<Set<string>>;
  fontSize: number;
  isEnglish: boolean;
  lowPerfMode: boolean;
  outerContainerRef: MutableRefObject<HTMLDivElement | null>;
  outerLeftWidth: number;
  desktopFPS: "auto" | 15 | 24 | 30 | 45 | 60;
  desktopQuality: "low" | "balanced" | "high";
  desktopColorDepth: "auto" | "low" | "medium" | "high" | "full";
  confirm: (options: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
  }) => Promise<boolean>;
  buildLauncherTab: (id: number) => TerminalTab;
  ensureTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: {
      reuseExisting?: boolean;
      replaceTabId?: number | null;
    },
  ) => number;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
  setActiveTerminalId: (id: number | null) => void;
  setTerminals: (
    updater:
      | TerminalTab[]
      | ((prev: TerminalTab[]) => TerminalTab[]),
  ) => void;
  terminals: TerminalTab[];
  t: (key: string, params?: Record<string, string | number>) => string;
  openStandaloneVncWindow: (payload: {
    sessionId: string;
    connectionId: string;
    title: string;
  }) => Promise<void>;
};

export function useWorkspaceTerminalConnection({
  activeTerminal,
  connect,
  disconnect,
  reconnect,
  connectPendingRef,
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
}: UseWorkspaceTerminalConnectionArgs) {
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
        connectPendingRef.current.has(nodeId)
      ) {
        const existing = terminals.find((item) => item.nodeId === nodeId);
        if (existing) {
          setActiveTerminalId(existing.id);
        }
        return;
      }

      if (!duplicate) {
        connectPendingRef.current.add(nodeId);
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
        errorContext = {
          protocol: connection.protocol,
          host: connection.host,
          port: connection.port,
        };

        if (!isTerminalProtocol(connection.protocol)) {
          if (isDesktopProtocol(connection.protocol)) {
            const launch = ensureApiValue(
              await openRuntimeConnection(nodeId, {
                profile: resolveDesktopPerformanceProfile({
                  desktopQuality,
                  desktopColorDepth,
                  lowPerfMode,
                }),
                targetFps: resolveEffectiveDesktopFps({
                  desktopFPS,
                  lowPerfMode,
                }),
              }),
            );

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

          const message = t("workspaceTerminals.unsupportedWorkspaceProtocol");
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
            throw new Error(t("workspaceTerminals.trustCanceled"));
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
        const message = humanizeConnectionError(rawMessage, {
          isEnglish,
          protocol: errorContext?.protocol,
          host: errorContext?.host,
          port: errorContext?.port,
        });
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
          connectPendingRef.current.delete(nodeId);
        }
      }
    },
    [
      activeTerminal,
      buildLauncherTab,
      confirm,
      connect,
      connectPendingRef,
      desktopColorDepth,
      desktopFPS,
      desktopQuality,
      ensureTerminal,
      fontSize,
      isEnglish,
      lowPerfMode,
      openStandaloneVncWindow,
      outerContainerRef,
      outerLeftWidth,
      refreshTerminalWorkingDirectory,
      setActiveTerminalId,
      setTerminals,
      t,
      terminals,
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
    [reconnect, t],
  );

  return {
    connectToTerminal,
    disconnectWorkspaceSession,
    reconnectWorkspaceSession,
  };
}
