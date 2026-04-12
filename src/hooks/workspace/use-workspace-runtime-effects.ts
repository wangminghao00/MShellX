"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ReadonlyURLSearchParams } from "next/navigation";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import type { WorkspaceSessionDescriptor } from "@services/api/workspace-sessions";
import type { ConnectionTreeNode } from "@models/workspace/workspace-page-model";
import type { TranslateFn } from "@i18n/messages";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceRuntimeEffectsArgs = {
  active: boolean;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
  connectionTree: ConnectionTreeNode[];
  t: TranslateFn;
  reconnectWorkspaceSession: (
    terminal: TerminalTab,
  ) => Promise<WorkspaceSessionDescriptor>;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
  searchParams: ReadonlyURLSearchParams;
  selectedNodeIp: string;
  terminals: TerminalTab[];
};

export function useWorkspaceRuntimeEffects({
  active,
  connectToTerminal,
  connectionTree,
  t,
  reconnectWorkspaceSession,
  refreshTerminalWorkingDirectory,
  searchParams,
  selectedNodeIp,
  terminals,
}: UseWorkspaceRuntimeEffectsArgs) {
  const autoOpenedConnectionRef = useRef<string | null>(null);
  const terminalsRef = useRef(terminals);
  const reconnectingTerminalIdsRef = useRef<Set<number>>(new Set());
  const reconnectTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const cwdRefreshTimersRef = useRef<Map<string, number[]>>(
    new Map(),
  );
  const patchWorkspaceTerminal = useWorkspaceStore(
    (state) => state.patchWorkspaceTerminal,
  );

  useEffect(() => {
    terminalsRef.current = terminals;
  }, [terminals]);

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
        return;
      }

      reconnectingTerminalIdsRef.current.add(terminalId);
      patchWorkspaceTerminal(terminalId, (terminal) => ({
        ...terminal,
        status: "reconnecting",
        errorMessage: null,
        recoveryAttempts: (terminal.recoveryAttempts ?? 0) + 1,
      }));

      try {
        const nextSession = await reconnectWorkspaceSession(target);
        const nextSessionId =
          nextSession.terminalSessionId ?? target.terminalSessionId ?? null;
        patchWorkspaceTerminal(terminalId, (terminal) => ({
          ...terminal,
          workspaceSessionId: nextSession.workspaceSessionId,
          terminalSessionId: nextSessionId ?? undefined,
          transferSessionId:
            nextSession.transferSessionId ?? terminal.transferSessionId,
          status: "connected",
          errorMessage: null,
          lastConnectedAt: Date.now(),
          lastHealthCheckAt: Date.now(),
        }));
        if (nextSessionId) {
          void refreshTerminalWorkingDirectory(terminalId, nextSessionId).catch(
            () => undefined,
          );
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : t("workspaceRuntime.autoReconnectFailed");
        patchWorkspaceTerminal(terminalId, (terminal) => ({
          ...terminal,
          status: "error",
          errorMessage: message,
        }));
      } finally {
        reconnectingTerminalIdsRef.current.delete(terminalId);
      }
    },
    [
      reconnectWorkspaceSession,
      refreshTerminalWorkingDirectory,
      patchWorkspaceTerminal,
      t,
      terminals,
    ],
  );

  // Single subscription: handles status sync, cwd refresh on connect, and auto-reconnect scheduling.
  useEffect(() => {
    if (!active) {
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const cwdRefreshTimers = cwdRefreshTimersRef.current;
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

    void import("@services/client/app-websocket-client")
      .then(({ appWebSocketClient }) => {
        if (cancelled) {
          return;
        }
        unsubscribe = appWebSocketClient.subscribeSessionStatus((payload) => {
          const target = terminalsRef.current.find(
            (terminal) => getWorkspaceTerminalSessionId(terminal) === payload.sessionId,
          );
          if (!target) return;
          const statusProtected =
            target.status === "closing" || target.status === "close_failed";
          // 1. Sync terminal status.
          patchWorkspaceTerminal(target.id, (terminal) => ({
            ...(terminal.status === "closing" || terminal.status === "close_failed"
              ? {
                  ...terminal,
                  errorMessage: payload.detail ?? terminal.errorMessage,
                }
              : {
                  ...terminal,
                  status:
                    payload.status === "connected"
                      ? "connected"
                      : "disconnected",
                  errorMessage: payload.detail ?? terminal.errorMessage,
                }),
          }));

          if (!isTerminalProtocol(target.protocol)) {
            return;
          }
          if (statusProtected) {
            return;
          }

          if (payload.status === "connected") {
            // 2. Schedule cwd refresh after connection.
            const existingTimers = cwdRefreshTimers.get(payload.sessionId) ?? [];
            existingTimers.forEach((timer) => clearTimeout(timer));
            const timers = [250, 900].map((delay) =>
              window.setTimeout(() => {
                void refreshTerminalWorkingDirectory(target.id, payload.sessionId).catch(
                  () => undefined,
                );
              }, delay),
            );
            cwdRefreshTimers.set(payload.sessionId, timers);
          } else {
            // 3. Schedule auto-reconnect on disconnect/error (up to 3 attempts).
            const nextAttempt = (target.recoveryAttempts ?? 0) + 1;
            if (nextAttempt <= 3) {
              scheduleReconnect(target.id, nextAttempt);
            }
          }
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribe?.();
      reconnectTimers.forEach((timer) => clearTimeout(timer));
      reconnectTimers.clear();
      cwdRefreshTimers.forEach((timers) =>
        timers.forEach((timer) => clearTimeout(timer)),
      );
      cwdRefreshTimers.clear();
    };
  }, [active, patchWorkspaceTerminal, performAutoReconnect, refreshTerminalWorkingDirectory]);
}
