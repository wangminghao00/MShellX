"use client";

import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { toast } from "sonner";
import { getTerminalSessionSnapshot } from "@services/api/terminal-sessions";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import type {
  ConnectionStatus,
  ShellEventPayload,
  XtermLike,
} from "./terminal-view-types";
import {
  CONNECTION_STATUS_TIMEOUT_MS,
  normalizeOutputNewlines,
  terminalSessionsPendingHistoryReplay,
} from "./terminal-view-utils";

type UseTerminalShellSyncOptions = {
  sessionId: string;
  terminalEpoch: number;
  searchOpen?: boolean;
  searchQuery?: string;
  finalizeBootstrap: () => void;
  handleMissingSession: (message: string) => void;
  runSearch: (direction: "next" | "previous", incremental?: boolean) => boolean;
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
  searchOpen,
  searchQuery,
  finalizeBootstrap,
  handleMissingSession,
  runSearch,
  terminalRef,
  hasConnectedMessageRef,
  suppressBootstrapOutputRef,
  lastShellEventSeqRef,
  connectionTimeoutRef,
  connectionStatusRef,
  setConnectionStatus,
}: UseTerminalShellSyncOptions) {
  useEffect(() => {
    if (terminalEpoch === 0 || !terminalRef.current) {
      return;
    }

    let disposed = false;
    let hydrationComplete = false;
    const pendingEvents: ShellEventPayload[] = [];
    let maxHydratedSeq = 0;
    let fallbackSnapshotEvents: ShellEventPayload[] | null = null;
    const replaySnapshotOnSubscribe =
      terminalSessionsPendingHistoryReplay.has(sessionId);
    if (replaySnapshotOnSubscribe) {
      terminalSessionsPendingHistoryReplay.delete(sessionId);
    }
    let releaseActiveTerminalView:
      | (() => Promise<void>)
      | null = null;

    const hydrateFromSnapshot = (events: ShellEventPayload[]) => {
      lastShellEventSeqRef.current = 0;
      maxHydratedSeq = 0;
      events.forEach((payload) =>
        applyShellEvent(payload, { replayingSnapshot: true }),
      );
      lastShellEventSeqRef.current = maxHydratedSeq;
      hydrationComplete = true;
      while (pendingEvents.length > 0) {
        const next = pendingEvents.shift();
        if (next) {
          applyShellEvent(next);
        }
      }
    };

    const markHydratedWithoutReplay = (events: ShellEventPayload[]) => {
      maxHydratedSeq = 0;
      events.forEach((payload) => {
        maxHydratedSeq = Math.max(maxHydratedSeq, payload.seq);
      });
      lastShellEventSeqRef.current = maxHydratedSeq;
      hydrationComplete = true;
      while (pendingEvents.length > 0) {
        const next = pendingEvents.shift();
        if (next) {
          applyShellEvent(next);
        }
      }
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
      if (!terminal) return;
      if (replayingSnapshot) {
        maxHydratedSeq = Math.max(maxHydratedSeq, payload.seq);
      } else {
        lastShellEventSeqRef.current = payload.seq;
      }

      if (payload.kind === "output") {
        // 直接渲染，不缓存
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
        handleMissingSession(message);
      });

    if (replaySnapshotOnSubscribe) {
      if (process.env.NODE_ENV === "development") {
        console.debug("[mshellx] terminal history replay request", {
          sessionId,
          terminalEpoch,
        });
      }
      void getTerminalSessionSnapshot(sessionId)
        .then((snapshot) => {
          if (disposed) return;
          if (process.env.NODE_ENV === "development") {
            console.debug("[mshellx] terminal history replay response", {
              sessionId,
              events: snapshot.events.length,
            });
          }
          hydrateFromSnapshot(snapshot.events);
        })
        .catch(() => {
          if (disposed) return;
          if (fallbackSnapshotEvents) {
            hydrateFromSnapshot(fallbackSnapshotEvents);
            return;
          }
          hydrationComplete = true;
          while (pendingEvents.length > 0) {
            const next = pendingEvents.shift();
            if (next) {
              applyShellEvent(next);
            }
          }
        });
    }

    const unsubscribe = appWebSocketClient.subscribeTerminal((event) => {
      if (disposed || event.sessionId !== sessionId) return;

      if (event.type === "terminalSnapshot") {
        if (process.env.NODE_ENV === "development") {
          console.debug("[mshellx] terminal websocket snapshot", {
            sessionId,
            replaySnapshotOnSubscribe,
            events: event.events.length,
          });
        }
        if (replaySnapshotOnSubscribe) {
          fallbackSnapshotEvents = event.events;
          return;
        }
        if (!hydrationComplete) {
          hydrateFromSnapshot(event.events);
          return;
        }
        markHydratedWithoutReplay(event.events);
        return;
      }

      const payload: ShellEventPayload = {
        seq: event.seq,
        sessionId: event.sessionId,
        kind: event.kind,
        data: event.data,
      };

      if (hydrationComplete) {
        applyShellEvent(payload);
      } else {
        pendingEvents.push(payload);
      }
    });

    if (connectionStatusRef.current === "connecting") {
      connectionTimeoutRef.current = window.setTimeout(() => {
        if (!disposed && connectionStatusRef.current === "connecting") {
          connectionStatusRef.current = "error";
          setConnectionStatus("error");
          toast.error("Connection failed: timeout after 15 seconds");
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
    runSearch,
    searchOpen,
    searchQuery,
    sessionId,
    setConnectionStatus,
    suppressBootstrapOutputRef,
    terminalEpoch,
    terminalRef,
  ]);
}
