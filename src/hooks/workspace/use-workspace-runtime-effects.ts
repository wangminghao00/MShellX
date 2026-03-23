"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ReadonlyURLSearchParams } from "@hooks/app/router-navigation";
import { toast } from "sonner";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  getDesktopSessionSnapshot,
  type DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import { runtimeEventClient } from "@services/client/runtime-event-client";
import { launchStartupVncCliRequest } from "@services/api/runtime-sessions";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import {
  isDesktopProtocol,
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import type { ConnectionTreeNode } from "@models/workspace/workspace-page-model";
import type { TranslateFn } from "@i18n/messages";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceRuntimeEffectsArgs = {
  active: boolean;
  lowPerfMode: boolean;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
  connectionTree: ConnectionTreeNode[];
  t: TranslateFn;
  reconnectWorkspaceSession: (terminal: TerminalTab) => Promise<string>;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
  searchParams: ReadonlyURLSearchParams;
  selectedNodeIp: string;
  setTerminals: (
    updater: TerminalTab[] | ((prev: TerminalTab[]) => TerminalTab[]),
  ) => void;
  terminals: TerminalTab[];
  openStandaloneVncWindow: (payload: {
    sessionId: string;
    connectionId: string;
    title: string;
  }) => Promise<void>;
};

const DESKTOP_STATUS_POLL_INTERVAL_MS = 3000;
const LOW_PERF_DESKTOP_STATUS_POLL_INTERVAL_MS = 8000;

function mapDesktopSnapshotStatus(
  snapshot: DesktopSessionSnapshot,
): NonNullable<TerminalTab["status"]> {
  if (snapshot.state === "connected" || snapshot.state === "ready") {
    return snapshot.workerState === "degraded" ? "degraded" : "connected";
  }
  if (snapshot.state === "degraded") {
    return snapshot.workerState === "degraded" ? "degraded" : "connected";
  }
  if (snapshot.state === "connecting") {
    return "connecting";
  }
  if (snapshot.state === "reconnecting") {
    return "reconnecting";
  }
  if (snapshot.state === "disconnected") {
    return "disconnected";
  }
  return "error";
}

function getDesktopStatusMessage(
  snapshot: DesktopSessionSnapshot,
  t: TranslateFn,
) {
  const mappedStatus = mapDesktopSnapshotStatus(snapshot);
  if (mappedStatus === "connected" || mappedStatus === "connecting" || mappedStatus === "reconnecting") {
    return null;
  }
  if (snapshot.lastError) {
    return snapshot.lastError;
  }
  if (mappedStatus === "degraded") {
    return t("workspaceRuntime.desktopWorkerDegraded");
  }
  if (mappedStatus === "disconnected") {
    return t("workspaceRuntime.desktopDisconnected");
  }
  return t("workspaceRuntime.desktopErrored");
}

export function useWorkspaceRuntimeEffects({
  active,
  lowPerfMode,
  connectToTerminal,
  connectionTree,
  t,
  reconnectWorkspaceSession,
  refreshTerminalWorkingDirectory,
  searchParams,
  selectedNodeIp,
  setTerminals,
  terminals,
  openStandaloneVncWindow,
}: UseWorkspaceRuntimeEffectsArgs) {
  const autoOpenedConnectionRef = useRef<string | null>(null);
  const startupCliLaunchHandledRef = useRef(false);
  const desktopStatusPollInFlightRef = useRef(false);
  const terminalsRef = useRef(terminals);
  const reconnectingTerminalIdsRef = useRef<Set<number>>(new Set());
  const reconnectTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  useEffect(() => {
    terminalsRef.current = terminals;
  }, [terminals]);

  useEffect(() => {
    if (!active) {
      return;
    }
    return runtimeEventClient.subscribeSessionStatus((payload) => {
      setTerminals((prev) =>
        prev.map((terminal) => {
          if (getWorkspaceTerminalSessionId(terminal) !== payload.sessionId) {
            return terminal;
          }
          return {
            ...terminal,
            status:
              payload.status === "connected"
                ? "connected"
                : payload.status === "disconnected"
                  ? "disconnected"
                  : "error",
            errorMessage: payload.detail ?? terminal.errorMessage,
          };
        }),
      );
    });
  }, [active, setTerminals]);

  useEffect(() => {
    if (!active) {
      return;
    }
    let cancelled = false;

    const syncDesktopStatuses = () => {
      const desktopTargets = terminalsRef.current.filter(
        (terminal) =>
          terminal.runtimeSessionId &&
          isDesktopProtocol(terminal.protocol) &&
          terminal.kind === "desktop",
      );
      if (desktopTargets.length === 0 || desktopStatusPollInFlightRef.current) {
        return;
      }

      desktopStatusPollInFlightRef.current = true;
      void Promise.all(
        desktopTargets.map(async (terminal) => {
          try {
            const snapshot = ensureApiValue(await getDesktopSessionSnapshot(terminal.runtimeSessionId!));
            return { terminalId: terminal.id, snapshot };
          } catch (error) {
            return {
              terminalId: terminal.id,
              error:
                error instanceof Error
                  ? error.message
                  : t("workspaceRuntime.desktopSnapshotUnavailable"),
            };
          }
        }),
      )
        .then((results) => {
          if (cancelled) {
            return;
          }
          const resultMap = new Map(results.map((result) => [result.terminalId, result]));
          setTerminals((prev) =>
            prev.map((terminal) => {
              const result = resultMap.get(terminal.id);
              if (!result) {
                return terminal;
              }

              if ("error" in result) {
                return {
                  ...terminal,
                  status:
                    terminal.status === "idle" ? terminal.status : "disconnected",
                  errorMessage: result.error,
                };
              }

              const nextStatus = mapDesktopSnapshotStatus(result.snapshot);
              return {
                ...terminal,
                status: nextStatus,
                errorMessage: getDesktopStatusMessage(result.snapshot, t),
                lastConnectedAt:
                  result.snapshot.metrics.connectedAt ?? terminal.lastConnectedAt,
                lastHealthCheckAt: Date.now(),
              };
            }),
          );
        })
        .finally(() => {
          desktopStatusPollInFlightRef.current = false;
        });
    };

    syncDesktopStatuses();
    const interval = window.setInterval(
      syncDesktopStatuses,
      lowPerfMode
        ? LOW_PERF_DESKTOP_STATUS_POLL_INTERVAL_MS
        : DESKTOP_STATUS_POLL_INTERVAL_MS,
    );
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [active, lowPerfMode, setTerminals, t]);

  useEffect(() => {
    if (!active) {
      return;
    }
    if (startupCliLaunchHandledRef.current) {
      return;
    }
    startupCliLaunchHandledRef.current = true;

    void launchStartupVncCliRequest()
       .then(async (response) => {
        const launch = ensureApiSuccess(response);
        if (!launch) {
          return;
        }

        await openStandaloneVncWindow({
          sessionId: launch.runtimeSessionId,
          connectionId: launch.connectionId,
          title: launch.displayName,
        });
        toast.success(launch.message);
      })
      .catch((error) => {
        toast.error(
          error instanceof Error
            ? error.message
            : t("workspaceRuntime.startupVncLaunchFailed"),
        );
      });
  }, [active, openStandaloneVncWindow, t]);

  useEffect(() => {
    if (!active) return;
    const connectionId = searchParams.get("connection");
    if (!connectionId) return;
    if (autoOpenedConnectionRef.current === connectionId) return;
    const stack = [...connectionTree];
    let matchedNode: ConnectionTreeNode | null = null;
    while (stack.length > 0) {
      const current = stack.shift()!;
      if (current.id === connectionId && current.type === "server") {
        matchedNode = current;
        break;
      }
      if (current.children?.length) {
        stack.push(...current.children);
      }
    }
    if (!matchedNode) return;
    autoOpenedConnectionRef.current = connectionId;
    const timer = window.setTimeout(() => {
      void connectToTerminal(
        matchedNode!.id,
        matchedNode!.name,
        matchedNode!.ip ?? selectedNodeIp,
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active, connectToTerminal, connectionTree, searchParams, selectedNodeIp]);

  const performAutoReconnect = useCallback(
    async (terminalId: number) => {
      if (reconnectingTerminalIdsRef.current.has(terminalId)) {
        return;
      }

      const target = terminals.find((terminal) => terminal.id === terminalId);
      if (!target) {
        return;
      }

      const targetSessionId = getWorkspaceTerminalSessionId(target);
      if (!targetSessionId || !isTerminalProtocol(target.protocol)) {
        if (target.runtimeSessionId && isDesktopProtocol(target.protocol)) {
          reconnectingTerminalIdsRef.current.add(terminalId);
          try {
            await reconnectWorkspaceSession(target);
            setTerminals((prev) =>
              prev.map((terminal) =>
                terminal.id === terminalId
                  ? {
                      ...terminal,
                      status: "connected",
                      errorMessage: null,
                      lastConnectedAt: Date.now(),
                      lastHealthCheckAt: Date.now(),
                    }
                  : terminal,
              ),
            );
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : t("workspaceRuntime.autoReconnectFailed");
            setTerminals((prev) =>
              prev.map((terminal) =>
                terminal.id === terminalId
                  ? {
                      ...terminal,
                      status: "error",
                      errorMessage: message,
                    }
                  : terminal,
              ),
            );
          } finally {
            reconnectingTerminalIdsRef.current.delete(terminalId);
          }
        }
        return;
      }

      reconnectingTerminalIdsRef.current.add(terminalId);
      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === terminalId
            ? {
                ...terminal,
                status: "reconnecting",
                errorMessage: null,
                recoveryAttempts: (terminal.recoveryAttempts ?? 0) + 1,
              }
            : terminal,
        ),
      );

      try {
        const nextSessionId = await reconnectWorkspaceSession(target);
        setTerminals((prev) =>
          prev.map((terminal) =>
            terminal.id === terminalId
              ? {
                  ...terminal,
                  terminalSessionId: nextSessionId,
                  status: "connected",
                  errorMessage: null,
                  lastConnectedAt: Date.now(),
                  lastHealthCheckAt: Date.now(),
                }
              : terminal,
          ),
        );
        void refreshTerminalWorkingDirectory(terminalId, nextSessionId).catch(
          () => undefined,
        );
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : t("workspaceRuntime.autoReconnectFailed");
        setTerminals((prev) =>
          prev.map((terminal) =>
            terminal.id === terminalId
              ? {
                  ...terminal,
                  status: "error",
                  errorMessage: message,
                }
              : terminal,
          ),
        );
      } finally {
        reconnectingTerminalIdsRef.current.delete(terminalId);
      }
    },
    [
      reconnectWorkspaceSession,
      refreshTerminalWorkingDirectory,
      setTerminals,
      t,
      terminals,
    ],
  );

  useEffect(() => {
    if (!active) {
      return;
    }

    const reconnectTimers = reconnectTimersRef.current;
    const scheduleReconnect = (terminalId: number, attempt: number) => {
      if (reconnectTimers.has(terminalId)) {
        return;
      }
      const delay = Math.min(1000 * Math.max(1, attempt), 5000);
      const timer = setTimeout(() => {
        reconnectTimers.delete(terminalId);
        void performAutoReconnect(terminalId);
      }, delay);
      reconnectTimers.set(terminalId, timer);
    };

    const unsubscribe = runtimeEventClient.subscribeSessionStatus((payload) => {
      const target = terminalsRef.current.find(
        (terminal) =>
          getWorkspaceTerminalSessionId(terminal) === payload.sessionId &&
          isTerminalProtocol(terminal.protocol),
      );
      if (!target || payload.status === "connected") {
        return;
      }
      const nextAttempt = (target.recoveryAttempts ?? 0) + 1;
      if (nextAttempt <= 3) {
        scheduleReconnect(target.id, nextAttempt);
      }
    });

    return () => {
      unsubscribe();
      reconnectTimers.forEach((timer) => clearTimeout(timer));
      reconnectTimers.clear();
    };
  }, [active, performAutoReconnect]);
}




