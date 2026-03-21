"use client";

import type { MutableRefObject } from "react";
import type { XtermLike } from "./terminal-view-types";
import { extractPromptTail, initializedShellSessions } from "./terminal-view-utils";

type TerminalBootstrapOptions = {
  sessionId: string;
  terminalRef: MutableRefObject<XtermLike | null>;
  hasPromptKickRef: MutableRefObject<boolean>;
  hasBootstrappedRef: MutableRefObject<boolean>;
  bootstrapOutputRef: MutableRefObject<string>;
  suppressBootstrapOutputRef: MutableRefObject<boolean>;
};

export function finalizeTerminalBootstrap({
  sessionId,
  terminalRef,
  hasPromptKickRef,
  hasBootstrappedRef,
  bootstrapOutputRef,
  suppressBootstrapOutputRef,
}: TerminalBootstrapOptions) {
  const terminal = terminalRef.current;
  if (!terminal || hasPromptKickRef.current || hasBootstrappedRef.current) {
    return;
  }

  hasPromptKickRef.current = true;
  hasBootstrappedRef.current = true;
  terminal.focus?.();

  window.setTimeout(() => {
    const snapshot = bootstrapOutputRef.current;
    const promptTail = extractPromptTail(snapshot);
    let bootstrapBody = snapshot;

    if (promptTail && snapshot.endsWith(promptTail)) {
      bootstrapBody = snapshot.slice(0, snapshot.length - promptTail.length);
    }

    const output = bootstrapBody.trim();
    if (output) {
      terminal.write(`${output}\r\n`);
    }

    suppressBootstrapOutputRef.current = false;
    initializedShellSessions.add(sessionId);
    bootstrapOutputRef.current = "";

    if (promptTail.trim()) {
      terminal.write(promptTail);
    }
  }, 260);
}
