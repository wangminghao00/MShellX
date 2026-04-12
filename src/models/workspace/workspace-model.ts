import type { WorkspaceRuntimeProtocol } from "@models/workspace/workspace-session";

export type WorkspaceTabKind = "terminal" | "launcher";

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
  workspaceSessionId?: string;
  terminalSessionId?: string;
  transferSessionId?: string;
  status?:
    | "idle"
    | "connecting"
    | "closing"
    | "close_failed"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error";
  errorMessage?: string | null;
  cwdPath?: string;
  cwdSyncVersion?: number;
  homePath?: string;
  lastHealthCheckAt?: number;
  lastConnectedAt?: number;
  recoveryAttempts?: number;
  search?: WorkspaceSearchState;
  commandHistory?: WorkspaceCommandHistoryEntry[];
  uiPaused?: boolean;
  transferState?: WorkspaceTabTransferState;
  transferIntentId?: string | null;
};
