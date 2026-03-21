import { tauriInvoke } from "@services/client/tauri-client";
import type { RuntimeSessionDescriptor, TerminalConnectRequest } from "@models/runtime/runtime-types";

export function openTerminalSession(request: TerminalConnectRequest) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_open", {
    request: { kind: "terminal", ...request },
  });
}
