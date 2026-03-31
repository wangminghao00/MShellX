"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ReadonlyURLSearchParams } from "next/navigation";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import type { ConnectionTreeNode } from "@models/workspace/workspace-page-model";
import type { TranslateFn } from "@i18n/messages";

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
  setTerminals,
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

  // Single subscription: handles status sync, cwd refresh on connect, and auto-reconnect scheduling.
  useEffect(() => {
    if (!active) {
      return;
    }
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

    const unsubscribe = appWebSocketClient.subscribeSessionStatus((payload) => {
      // 1. Sync terminal status.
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

      const target = terminalsRef.current.find(
        (terminal) =>
          getWorkspaceTerminalSessionId(terminal) === payload.sessionId &&
          isTerminalProtocol(terminal.protocol),
      );
      if (!target) return;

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

    return () => {
      unsubscribe();
      reconnectTimers.forEach((timer) => clearTimeout(timer));
      reconnectTimers.clear();
      cwdRefreshTimers.forEach((timers) =>
        timers.forEach((timer) => clearTimeout(timer)),
      );
      cwdRefreshTimers.clear();
    };
  }, [active, performAutoReconnect]);
}
