import { tauriInvoke } from "@services/client/tauri-client";
import type {
  OpenSessionRequest,
  RuntimeDesktopPreferences,
  RuntimeSessionDescriptor,
  StartupVncViewerCliLaunchResult,
  StartupVncViewerCliRequest,
} from "@models/runtime/runtime-types";

export function openRuntimeConnection(
  connectionId: string,
  desktopPreferences?: RuntimeDesktopPreferences,
) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_open_connection", {
    connectionId,
    desktopPreferences,
  });
}

export function openRuntimeSession(request: OpenSessionRequest) {
  return tauriInvoke<RuntimeSessionDescriptor>("runtime_sessions_open", { request });
}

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

export function peekStartupVncCliRequest() {
  return tauriInvoke<StartupVncViewerCliRequest | null>("runtime_sessions_peek_startup_vnc_cli_request");
}

export function launchStartupVncCliRequest() {
  return tauriInvoke<StartupVncViewerCliLaunchResult | null>("runtime_sessions_launch_startup_vnc_cli_request");
}

