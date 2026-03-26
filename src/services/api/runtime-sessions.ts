import { tauriInvoke } from "@services/client/tauri-client";
import type { RuntimeSessionDescriptor } from "@models/runtime/runtime-types";

export function closeRuntimeSession(sessionId: string) {
  return tauriInvoke("runtime_sessions_close", { sessionId });
}

export function reconnectRuntimeSession(sessionId: string) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_reconnect", { sessionId });
}

export function getRuntimeSession(sessionId: string) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_get", { sessionId });
}

export function listRuntimeSessions() {
  return tauriInvoke<RuntimeSessionDescriptor[]>("runtime_sessions_list");
}

