"use client";

import { useEffect } from "react";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import {
  normalizeRemotePath,
  resolveWorkingDirectoryFromCommand,
  stripTerminalReportSequences,
} from "./terminal-view-utils";
import type { ConnectionStatus, XtermLike } from "./terminal-view-types";

type UseTerminalInputSyncArgs = {
  terminalRef: React.MutableRefObject<XtermLike | null>;
  connectionStatusRef: React.MutableRefObject<ConnectionStatus>;
  commandBufferRef: React.MutableRefObject<string>;
  escapeSequenceRef: React.MutableRefObject<boolean>;
  workingDirectoryRef: React.MutableRefObject<string>;
  homeDirectoryRef: React.MutableRefObject<string>;
  handleMissingSession: (message: string) => void;
  onCdCommand?: (path: string) => void;
  onPwdCommand?: () => void;
  onCommandSubmit?: (command: string) => void;
  sessionId: string;
  terminalEpoch: number;
};

export function useTerminalInputSync({
  terminalRef,
  connectionStatusRef,
  commandBufferRef,
  escapeSequenceRef,
  workingDirectoryRef,
  homeDirectoryRef,
  handleMissingSession,
  onCdCommand,
  onPwdCommand,
  onCommandSubmit,
  sessionId,
  terminalEpoch,
}: UseTerminalInputSyncArgs) {
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;

    const trackWorkingDirectoryInput = (data: string) => {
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
            onCdCommand?.(
              normalizeRemotePath(nextPath ?? workingDirectoryRef.current),
            );
          }
          if (/^pwd(?:\s+.*)?$/.test(firstSegment)) {
            onPwdCommand?.();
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
    };

    const inputDisposable = terminal.onData((data: string) => {
      if (connectionStatusRef.current !== "connected") {
        return;
      }
      const outbound = stripTerminalReportSequences(data);
      if (!outbound) {
        return;
      }

      trackWorkingDirectoryInput(outbound);

      void appWebSocketClient.sendTerminalWrite(sessionId, outbound).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("Session not found")) {
          handleMissingSession(message);
          return;
        }
        console.error("Terminal write error:", message);
      });
    });

    return () => inputDisposable.dispose();
  }, [
    commandBufferRef,
    connectionStatusRef,
    escapeSequenceRef,
    handleMissingSession,
    homeDirectoryRef,
    onCdCommand,
    onPwdCommand,
    onCommandSubmit,
    sessionId,
    terminalEpoch,
    terminalRef,
    workingDirectoryRef,
  ]);
}
