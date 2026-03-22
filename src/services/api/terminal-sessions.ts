import { tauriInvoke } from "@services/client/tauri-client";
import type {
  RuntimeSessionDescriptor,
  TerminalConnectRequest,
  TerminalEventSnapshot,
} from "@models/runtime/runtime-types";

export function openTerminalSession(request: TerminalConnectRequest) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_open", {
    request: { kind: "terminal", ...request },
  });
}

export function getTerminalSessionSnapshot(sessionId: string) {
  return tauriInvoke<TerminalEventSnapshot>("terminal_sessions_snapshot", {
    sessionId,
  });
}

export function writeTerminalSession(sessionId: string, data: string) {
  return tauriInvoke("terminal_sessions_write", {
    sessionId,
    data,
  });
}

export function resizeTerminalSession(
  sessionId: string,
  rows: number,
  cols: number,
) {
  return tauriInvoke("terminal_sessions_resize", {
    sessionId,
    rows,
    cols,
  });
}
