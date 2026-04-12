import { tauriInvoke } from "@services/client/tauri-client";

export type TerminalEventPayload = {
  seq: number;
  sessionId: string;
  kind: "stdout" | "stderr" | "lifecycle";
  data: string;
};

export type TerminalEventSnapshot = {
  events: TerminalEventPayload[];
};

export function terminalWrite(terminalSessionId: string, data: string) {
  return tauriInvoke("terminal_write", { terminalSessionId, data });
}

export function terminalResize(
  terminalSessionId: string,
  rows: number,
  cols: number,
) {
  return tauriInvoke("terminal_resize", { terminalSessionId, rows, cols });
}

export function terminalSnapshot(terminalSessionId: string) {
  return tauriInvoke<TerminalEventSnapshot>("terminal_snapshot", {
    terminalSessionId,
  });
}

export function getTerminalSessionSnapshot(sessionId: string) {
  return terminalSnapshot(sessionId);
}
