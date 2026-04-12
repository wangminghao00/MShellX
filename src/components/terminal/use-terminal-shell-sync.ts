"use client";

import {
  useEffect,
  useEffectEvent,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import type {
  ConnectionStatus,
  PendingWorkingDirectorySync,
  ShellEventPayload,
  XtermLike,
} from "./terminal-view-types";
import {
  CONNECTION_STATUS_TIMEOUT_MS,
  normalizeOutputNewlines,
  resolveWorkingDirectoryFromPromptBuffer,
} from "./terminal-view-utils";

const SNAPSHOT_HYDRATION_TIMEOUT_MS = 180;

type UseTerminalShellSyncOptions = {
  sessionId?: string;
  terminalEpoch: number;
  handleMissingSession: (message: string) => void;
  terminalRef: MutableRefObject<XtermLike | null>;
  lastShellEventSeqRef: MutableRefObject<number>;
  connectionTimeoutRef: MutableRefObject<number | null>;
  connectionStatusRef: MutableRefObject<ConnectionStatus>;
  workingDirectoryRef: MutableRefObject<string>;
  homeDirectoryRef: MutableRefObject<string>;
  pendingWorkingDirectorySyncRef: MutableRefObject<PendingWorkingDirectorySync>;
  shellOutputBufferRef: MutableRefObject<string>;
  onCdCommand?: (path: string | null) => void;
  onPwdCommand?: (path: string) => void;
  onOutput?: (chunk: string) => void;
  setConnectionStatus: Dispatch<SetStateAction<ConnectionStatus>>;
};

export function useTerminalShellSync({
  sessionId,
  terminalEpoch,
  handleMissingSession,
  terminalRef,
  lastShellEventSeqRef,
  connectionTimeoutRef,
  connectionStatusRef,
  workingDirectoryRef,
  homeDirectoryRef,
  pendingWorkingDirectorySyncRef,
  shellOutputBufferRef,
  onCdCommand,
  onPwdCommand,
  onOutput,
  setConnectionStatus,
}: UseTerminalShellSyncOptions) {
  const { t } = useI18n();

  const applyShellEvent = useEffectEvent(
    (
      payload: ShellEventPayload,
      maxHydratedSeqRef: MutableRefObject<number>,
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
        maxHydratedSeqRef.current = Math.max(maxHydratedSeqRef.current, payload.seq);
      } else {
        lastShellEventSeqRef.current = payload.seq;
      }

      if (payload.kind === "stdout") {
        const normalizedOutput = normalizeOutputNewlines(payload.data);
        terminal.write(normalizedOutput);
        onOutput?.(normalizedOutput);
        shellOutputBufferRef.current = `${shellOutputBufferRef.current}${normalizedOutput}`.slice(-4096);

        const pendingSync = pendingWorkingDirectorySyncRef.current;
        if (pendingSync) {
          const resolvedPath = resolveWorkingDirectoryFromPromptBuffer(
            shellOutputBufferRef.current,
            homeDirectoryRef.current || workingDirectoryRef.current,
          );
          if (resolvedPath) {
            workingDirectoryRef.current = resolvedPath;
            pendingWorkingDirectorySyncRef.current = null;
            if (pendingSync.source === "cd") {
              onCdCommand?.(resolvedPath);
            } else {
              onPwdCommand?.(resolvedPath);
            }
          }
        }
        return;
      }

      if (payload.kind === "stderr") {
        terminal.write(
          `\r\n\x1b[31m${t("workspaceTerminals.runtimeErrorBanner", {
            detail: payload.data,
          })}\x1b[0m\r\n`,
        );
        return;
      }

      if (payload.kind !== "lifecycle") {
        return;
      }

      if (payload.data === "connected") {
        if (connectionTimeoutRef.current) {
          clearTimeout(connectionTimeoutRef.current);
          connectionTimeoutRef.current = null;
        }

        connectionStatusRef.current = "connected";
        setConnectionStatus("connected");
        return;
      }

      if (payload.data === "reconnecting") {
        connectionStatusRef.current = "reconnecting";
        setConnectionStatus("reconnecting");
        return;
      }

      if (payload.data === "degraded") {
        connectionStatusRef.current = "degraded";
        setConnectionStatus("degraded");
        return;
      }

      if (payload.data === "disconnected" || payload.data.startsWith("closed")) {
        connectionStatusRef.current = "disconnected";
        setConnectionStatus("disconnected");
      }
    },
  );

  const handleAcquireError = useEffectEvent((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    const normalized = message.trim().toLowerCase();
    if (
      normalized.includes("session not found") ||
      normalized.includes("runtime session not found") ||
      normalized.includes("会话不存在")
    ) {
      handleMissingSession(message);
      return;
    }
    if (
      normalized.includes("websocket connect failed") ||
      normalized.includes("websocket auth failed") ||
      normalized.includes("websocket auth timed out") ||
      normalized.includes("websocket closed before auth") ||
      normalized.includes("websocket is not connected")
    ) {
      return;
    }
    connectionStatusRef.current = "error";
    setConnectionStatus("error");
    toast.error(message);
  });

  useEffect(() => {
    if (!sessionId || terminalEpoch === 0 || !terminalRef.current) {
      return;
    }

    let disposed = false;
    let hydrationComplete = false;
    let snapshotHydrationTimedOut = false;
    let snapshotHydrationTimer: number | null = null;
    const pendingEvents: ShellEventPayload[] = [];
    const maxHydratedSeqRef = { current: 0 };
    let releaseActiveTerminalView:
      | (() => Promise<void>)
      | null = null;

    const flushPendingEvents = () => {
      while (pendingEvents.length > 0) {
        const next = pendingEvents.shift();
        if (next) {
          applyShellEvent(next, maxHydratedSeqRef);
        }
      }
    };

    const hydrateFromSnapshot = (events: ShellEventPayload[]) => {
      lastShellEventSeqRef.current = 0;
      maxHydratedSeqRef.current = 0;
      events.forEach((payload) =>
        applyShellEvent(payload, maxHydratedSeqRef, { replayingSnapshot: true }),
      );
      lastShellEventSeqRef.current = maxHydratedSeqRef.current;
      hydrationComplete = true;
      flushPendingEvents();
    };

    const markHydratedWithoutSnapshot = () => {
      if (hydrationComplete) {
        return;
      }
      hydrationComplete = true;
      flushPendingEvents();
    };

    snapshotHydrationTimer = window.setTimeout(() => {
      snapshotHydrationTimedOut = true;
      if (!disposed && pendingEvents.length > 0) {
        markHydratedWithoutSnapshot();
      }
    }, SNAPSHOT_HYDRATION_TIMEOUT_MS);

    const unsubscribe = appWebSocketClient.subscribeTerminal((event) => {
      if (disposed || event.sessionId !== sessionId) {
        return;
      }

      if (event.type === "terminalSnapshot") {
        if (snapshotHydrationTimer !== null) {
          window.clearTimeout(snapshotHydrationTimer);
          snapshotHydrationTimer = null;
        }
        snapshotHydrationTimedOut = false;
        if (hydrationComplete) {
          for (const payload of event.events) {
            maxHydratedSeqRef.current = Math.max(maxHydratedSeqRef.current, payload.seq);
          }
          lastShellEventSeqRef.current = Math.max(
            lastShellEventSeqRef.current,
            maxHydratedSeqRef.current,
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
        if (snapshotHydrationTimedOut) {
          markHydratedWithoutSnapshot();
        }
        return;
      }

      applyShellEvent(payload, maxHydratedSeqRef);
    });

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
        handleAcquireError(error);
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
      if (snapshotHydrationTimer !== null) {
        window.clearTimeout(snapshotHydrationTimer);
        snapshotHydrationTimer = null;
      }
      if (connectionTimeoutRef.current) {
        clearTimeout(connectionTimeoutRef.current);
        connectionTimeoutRef.current = null;
      }
    };
  }, [
    connectionStatusRef,
    connectionTimeoutRef,
    lastShellEventSeqRef,
    handleMissingSession,
    onCdCommand,
    onOutput,
    onPwdCommand,
    sessionId,
    setConnectionStatus,
    terminalEpoch,
    terminalRef,
    t,
  ]);
}
