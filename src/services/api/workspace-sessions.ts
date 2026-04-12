import { tauriInvoke } from "@services/client/tauri-client";

export type WorkspaceSessionHealth = {
  terminal: "connected" | "disconnected";
  transfer: "connected" | "disconnected" | "notApplicable";
  overall: "healthy" | "degraded" | "closed";
};

export type WorkspaceSessionDescriptor = {
  workspaceSessionId: string;
  connectionId: string;
  terminalSessionId?: string | null;
  transferSessionId?: string | null;
  health: WorkspaceSessionHealth;
};

export type WorkspaceSessionCloseScope = "all" | "terminal" | "transfer";

export function openWorkspaceSession(
  connectionId: string,
  passwordOverride?: string | null,
) {
  return tauriInvoke<WorkspaceSessionDescriptor>("workspace_sessions_open", {
    connectionId,
    passwordOverride,
  });
}

export function closeWorkspaceSession(
  workspaceSessionId: string,
  scope: WorkspaceSessionCloseScope = "all",
) {
  return tauriInvoke("workspace_sessions_close", {
    workspaceSessionId,
    scope,
  });
}

export function reopenWorkspaceTerminal(
  workspaceSessionId: string,
  passwordOverride?: string | null,
) {
  return tauriInvoke<WorkspaceSessionDescriptor>(
    "workspace_sessions_reopen_terminal",
    { workspaceSessionId, passwordOverride },
  );
}
