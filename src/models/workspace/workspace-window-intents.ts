import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";

export type WorkspaceWindowIntentKind = "transferTerminalTab";

export type WorkspaceWindowIntentStatus =
  | "pending"
  | "claimed"
  | "committed"
  | "aborted";

export type TransferTerminalTabIntentPayload = {
  tab: WorkspaceTerminalTab;
  wasActive: boolean;
};

export type WorkspaceWindowIntentPayload = TransferTerminalTabIntentPayload;

export type WorkspaceWindowIntentRecord = {
  intentId: string;
  kind: WorkspaceWindowIntentKind;
  status: WorkspaceWindowIntentStatus;
  payload: WorkspaceWindowIntentPayload;
  sourceWindowId?: string | null;
  targetWindowId?: string | null;
  preferredTitle?: string | null;
  reason?: string | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
};

export type WorkspaceWindowIntentCreateRequest = {
  kind: WorkspaceWindowIntentKind;
  payload: WorkspaceWindowIntentPayload;
  preferredTitle?: string | null;
};

export type WorkspaceWindowIntentCreateResult = {
  intentId: string;
};

export type WorkspaceWindowIntentLookupRequest = {
  intentId: string;
};

export type WorkspaceWindowIntentAbortRequest = {
  intentId: string;
  reason?: string | null;
};

export type WorkspaceWindowLaunchContext =
  | {
      kind: "transferExistingTerminal";
      transferId: string;
    }
  | {
      kind: "openConnectionInNewProcess";
      connectionId: string;
      nodeName: string;
      nodeIp?: string | null;
    };

export type WorkspaceWindowSpawnProcessRequest = {
  launchContext: WorkspaceWindowLaunchContext;
};

export type WorkspaceWindowSpawnProcessResult = {
  pid?: number | null;
};

export function isTransferTerminalTabIntent(
  intent: WorkspaceWindowIntentRecord,
): intent is WorkspaceWindowIntentRecord & {
  kind: "transferTerminalTab";
  payload: TransferTerminalTabIntentPayload;
} {
  return intent.kind === "transferTerminalTab";
}

export function isTransferExistingTerminalLaunchContext(
  context: WorkspaceWindowLaunchContext | null,
): context is Extract<WorkspaceWindowLaunchContext, { kind: "transferExistingTerminal" }> {
  return context?.kind === "transferExistingTerminal";
}
