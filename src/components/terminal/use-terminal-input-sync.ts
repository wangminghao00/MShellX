"use client";

import { useEffect, useEffectEvent, type MutableRefObject } from "react";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import {
  resolveWorkingDirectoryFromCommand,
  stripTerminalReportSequences,
} from "./terminal-view-utils";
import type {
  ConnectionStatus,
  PendingWorkingDirectorySync,
  XtermLike,
} from "./terminal-view-types";

type UseTerminalInputSyncArgs = {
  terminalRef: MutableRefObject<XtermLike | null>;
  connectionStatusRef: MutableRefObject<ConnectionStatus>;
  commandBufferRef: MutableRefObject<string>;
  escapeSequenceRef: MutableRefObject<boolean>;
  workingDirectoryRef: MutableRefObject<string>;
  homeDirectoryRef: MutableRefObject<string>;
  pendingWorkingDirectorySyncRef: MutableRefObject<PendingWorkingDirectorySync>;
  handleMissingSession: (message: string) => void;
  onCdCommand?: (path: string | null) => void;
  onPwdCommand?: (path: string) => void;
  onCommandSubmit?: (command: string) => void;
  normalizeInputData?: (data: string) => string;
  sessionId?: string;
  terminalEpoch: number;
};

export function useTerminalInputSync({
  terminalRef,
  connectionStatusRef,
  commandBufferRef,
  escapeSequenceRef,
  workingDirectoryRef,
  homeDirectoryRef,
  pendingWorkingDirectorySyncRef,
  handleMissingSession,
  onCdCommand: _onCdCommand,
  onPwdCommand: _onPwdCommand,
  onCommandSubmit,
  normalizeInputData,
  sessionId,
  terminalEpoch,
}: UseTerminalInputSyncArgs) {
  void _onCdCommand;
  void _onPwdCommand;

  const trackWorkingDirectoryInput = useEffectEvent((data: string) => {
    for (const char of data) {
      if (escapeSequenceRef.current) {
        if (char >= "@" && char <= "~") {
          escapeSequenceRef.current = false;
        }
        continue;
      }

      if (char === "\u001b") {
        escapeSequenceRef.current = true;
        continue;
      }

      if (char === "\r" || char === "\n") {
        const command = commandBufferRef.current.trim();
        commandBufferRef.current = "";
        if (!command) continue;
        const nextPath = resolveWorkingDirectoryFromCommand(
          command,
          workingDirectoryRef.current,
          homeDirectoryRef.current || workingDirectoryRef.current,
        );
        const firstSegment = command.split(/&&|\|\||;|\|/)[0]?.trim() ?? "";
        if (/^cd(?:\s+.*)?$/.test(firstSegment)) {
          pendingWorkingDirectorySyncRef.current = {
            source: "cd",
            expectedPath: nextPath,
          };
        }
        if (/^pwd(?:\s+.*)?$/.test(firstSegment)) {
          pendingWorkingDirectorySyncRef.current = {
            source: "pwd",
            expectedPath: workingDirectoryRef.current,
          };
        }
        onCommandSubmit?.(command);
        continue;
      }

      if (char === "\u007f" || char === "\b") {
        commandBufferRef.current = commandBufferRef.current.slice(0, -1);
        continue;
      }

      if (char === "\u0015") {
        commandBufferRef.current = "";
        continue;
      }

      if (char < " ") {
        continue;
      }

      commandBufferRef.current += char;
    }
  });

  const handleWriteError = useEffectEvent((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("Session not found")) {
      handleMissingSession(message);
      return;
    }
    console.error("Terminal write error:", message);
  });

  useEffect(() => {
    if (!sessionId) {
      return;
    }

    const terminal = terminalRef.current;
    if (!terminal) return;

    const inputDisposable = terminal.onData((data: string) => {
      if (connectionStatusRef.current !== "connected") {
        return;
      }
      const normalizedInput = normalizeInputData ? normalizeInputData(data) : data;
      const outbound = stripTerminalReportSequences(normalizedInput);
      if (!outbound) {
        return;
      }

      trackWorkingDirectoryInput(outbound);

      void appWebSocketClient.sendTerminalWrite(sessionId, outbound).catch(handleWriteError);
    });

    return () => inputDisposable.dispose();
  }, [sessionId, terminalEpoch, terminalRef, connectionStatusRef, normalizeInputData]);
}
