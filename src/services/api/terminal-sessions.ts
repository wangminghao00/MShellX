import { tauriInvoke } from "@services/client/tauri-client";
import type { RuntimeSessionDescriptor, TerminalConnectRequest } from "@models/runtime/runtime-types";

export type TerminalSessionSnapshot = {
  events: Array<{
    seq: number;
    sessionId: string;
    kind: "output" | "error" | "status";
    data: string;
  }>;
};

export function openTerminalSession(request: TerminalConnectRequest) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_open", {
    request: { kind: "terminal", ...request },
  });
}

export function getTerminalSessionSnapshot(sessionId: string) {
  return tauriInvoke<TerminalSessionSnapshot>("terminal_sessions_snapshot", { sessionId });
}

