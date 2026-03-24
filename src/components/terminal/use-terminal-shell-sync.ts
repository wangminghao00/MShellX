"use client";

import {
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import type {
  ConnectionStatus,
  ShellEventPayload,
  XtermLike,
} from "./terminal-view-types";
import {
  CONNECTION_STATUS_TIMEOUT_MS,
  normalizeOutputNewlines,
} from "./terminal-view-utils";

type UseTerminalShellSyncOptions = {
  sessionId: string;
  terminalEpoch: number;
  finalizeBootstrap: () => void;
  handleMissingSession: (message: string) => void;
  terminalRef: MutableRefObject<XtermLike | null>;
  hasConnectedMessageRef: MutableRefObject<boolean>;
  suppressBootstrapOutputRef: MutableRefObject<boolean>;
  lastShellEventSeqRef: MutableRefObject<number>;
  connectionTimeoutRef: MutableRefObject<number | null>;
  connectionStatusRef: MutableRefObject<ConnectionStatus>;
  setConnectionStatus: Dispatch<SetStateAction<ConnectionStatus>>;
};

export function useTerminalShellSync({
  sessionId,
  terminalEpoch,
  finalizeBootstrap,
  handleMissingSession,
  terminalRef,
  hasConnectedMessageRef,
  suppressBootstrapOutputRef,
  lastShellEventSeqRef,
  connectionTimeoutRef,
  connectionStatusRef,
  setConnectionStatus,
}: UseTerminalShellSyncOptions) {
  const { t } = useI18n();

  useEffect(() => {
    if (terminalEpoch === 0 || !terminalRef.current) {
      return;
    }

    let disposed = false;
    let hydrationComplete = false;
    const pendingEvents: ShellEventPayload[] = [];
    let maxHydratedSeq = 0;
    let releaseActiveTerminalView:
      | (() => Promise<void>)
      | null = null;

    const flushPendingEvents = () => {
      while (pendingEvents.length > 0) {
        const next = pendingEvents.shift();
        if (next) {
          applyShellEvent(next);
        }
      }
    };

    const hydrateFromSnapshot = (events: ShellEventPayload[]) => {
      lastShellEventSeqRef.current = 0;
      maxHydratedSeq = 0;
      events.forEach((payload) =>
        applyShellEvent(payload, { replayingSnapshot: true }),
      );
      lastShellEventSeqRef.current = maxHydratedSeq;
      hydrationComplete = true;
      flushPendingEvents();
    };

    const markHydratedWithoutSnapshot = () => {
      hydrationComplete = true;
      flushPendingEvents();
    };

    const applyShellEvent = (
      payload: ShellEventPayload,
      options?: { replayingSnapshot?: boolean },
    ) => {
      const replayingSnapshot = options?.replayingSnapshot === true;
      if (!replayingSnapshot && payload.seq <= lastShellEventSeqRef.current) {
        return;
      }

      const terminal = terminalRef.current;
      if (!terminal) {
        return;
      }
      if (replayingSnapshot) {
        maxHydratedSeq = Math.max(maxHydratedSeq, payload.seq);
      } else {
        lastShellEventSeqRef.current = payload.seq;
      }

      if (payload.kind === "output") {
        terminal.write(normalizeOutputNewlines(payload.data));
        return;
      }

      if (payload.kind === "error") {
        setConnectionStatus("error");
        terminal.write(`\r\n\x1b[31m[mshellx] ${payload.data}\x1b[0m\r\n`);
        return;
      }

      if (payload.data === "connected") {
        if (connectionTimeoutRef.current) {
          clearTimeout(connectionTimeoutRef.current);
          connectionTimeoutRef.current = null;
        }

        setConnectionStatus("connected");
        if (!hasConnectedMessageRef.current) {
          hasConnectedMessageRef.current = true;
          terminal.write("\x1b[32m[mshellx] Connected\x1b[0m\r\n");
        }
        if (!suppressBootstrapOutputRef.current) {
          return;
        }
        window.setTimeout(finalizeBootstrap, 220);
        return;
      }

      if (payload.data.startsWith("closed")) {
        connectionStatusRef.current = "disconnected";
        setConnectionStatus("disconnected");
      }
    };

    const unsubscribe = appWebSocketClient.subscribeTerminal((event) => {
      if (disposed || event.sessionId !== sessionId) {
        return;
      }

      if (event.type === "terminalSnapshot") {
        if (hydrationComplete) {
          for (const payload of event.events) {
            maxHydratedSeq = Math.max(maxHydratedSeq, payload.seq);
          }
          lastShellEventSeqRef.current = Math.max(
            lastShellEventSeqRef.current,
            maxHydratedSeq,
          );
          return;
        }
        hydrateFromSnapshot(event.events);
        return;
      }

      const payload: ShellEventPayload = {
        seq: event.seq,
        sessionId: event.sessionId,
        kind: event.kind,
        data: event.data,
      };

      if (!hydrationComplete) {
        pendingEvents.push(payload);
        markHydratedWithoutSnapshot();
        return;
      }

      applyShellEvent(payload);
    });

    const isMissingSessionMessage = (message: string) => {
      const normalized = message.trim().toLowerCase();
      return (
        normalized.includes("session not found") ||
        normalized.includes("runtime session not found") ||
        normalized.includes("会话不存在")
      );
    };

    const isRecoverableRealtimeConnectError = (message: string) => {
      const normalized = message.trim().toLowerCase();
      return (
        normalized.includes("websocket connect failed") ||
        normalized.includes("websocket auth failed") ||
        normalized.includes("websocket auth timed out") ||
        normalized.includes("websocket closed before auth") ||
        normalized.includes("websocket is not connected")
      );
    };

    void appWebSocketClient
      .acquireActiveTerminalView(sessionId)
      .then((handle) => {
        if (disposed) {
          void handle.release().catch(() => undefined);
          return;
        }
        releaseActiveTerminalView = handle.release;
      })
      .catch((error) => {
        if (disposed) return;
        const message = error instanceof Error ? error.message : String(error);
        if (isMissingSessionMessage(message)) {
          handleMissingSession(message);
          return;
        }
        if (isRecoverableRealtimeConnectError(message)) {
          return;
        }
        connectionStatusRef.current = "error";
        setConnectionStatus("error");
        toast.error(message);
      });

    if (connectionStatusRef.current === "connecting") {
      connectionTimeoutRef.current = window.setTimeout(() => {
        if (!disposed && connectionStatusRef.current === "connecting") {
          connectionStatusRef.current = "error";
          setConnectionStatus("error");
          toast.error(t("workspace.shellConnectTimeout"));
        }
      }, CONNECTION_STATUS_TIMEOUT_MS);
    }

    return () => {
      disposed = true;
      unsubscribe();
      void releaseActiveTerminalView?.().catch(() => undefined);
      if (connectionTimeoutRef.current) {
        clearTimeout(connectionTimeoutRef.current);
        connectionTimeoutRef.current = null;
      }
    };
  }, [
    connectionStatusRef,
    connectionTimeoutRef,
    finalizeBootstrap,
    handleMissingSession,
    hasConnectedMessageRef,
    lastShellEventSeqRef,
    sessionId,
    setConnectionStatus,
    suppressBootstrapOutputRef,
    terminalEpoch,
    terminalRef,
    t,
  ]);
}
