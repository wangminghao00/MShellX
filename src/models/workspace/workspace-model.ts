import type { WorkspaceRuntimeProtocol } from "@models/workspace/workspace-session";

export type WorkspaceTabKind = "terminal" | "desktop" | "launcher";

export type WorkspaceTabTransferState =
  | "idle"
  | "transferring"
  | "failedRecovering";

export type WorkspaceCommandHistoryEntry = {
  id: string;
  command: string;
  recordedAt: number;
};

export type WorkspaceSearchState = {
  query: string;
  activeMatchIndex: number;
  matchCount: number;
  isOpen: boolean;
};

export type WorkspaceTerminalTab = {
  id: number;
  nodeId: string;
  nodeName: string;
  nodeIp: string;
  protocol?: WorkspaceRuntimeProtocol;
  kind?: WorkspaceTabKind;
  terminalSessionId?: string;
  runtimeSessionId?: string;
  status?:
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error";
  errorMessage?: string | null;
  cwdPath?: string;
  homePath?: string;
  lastHealthCheckAt?: number;
  lastConnectedAt?: number;
  recoveryAttempts?: number;
  search?: WorkspaceSearchState;
  commandHistory?: WorkspaceCommandHistoryEntry[];
  uiPaused?: boolean;
  viewerAttached?: boolean;
  transferState?: WorkspaceTabTransferState;
  transferIntentId?: string | null;
};
