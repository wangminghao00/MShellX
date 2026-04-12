import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { z } from "zod";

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
  windowLabel: string;
};

const workspaceTerminalTabSchema = z
  .object({
    id: z.number().finite(),
    nodeId: z.string().min(1),
    nodeName: z.string().min(1),
    nodeIp: z.string(),
    protocol: z
      .enum(["ssh", "mosh", "telnet", "rlogin", "serial"])
      .optional()
      .nullable(),
    kind: z.literal("terminal").optional().nullable(),
    workspaceSessionId: z.string().optional().nullable(),
    terminalSessionId: z.string().optional().nullable(),
    transferSessionId: z.string().optional().nullable(),
    status: z
      .enum([
        "idle",
        "connecting",
        "closing",
        "close_failed",
        "connected",
        "reconnecting",
        "degraded",
        "disconnected",
        "error",
      ])
      .optional()
      .nullable(),
    errorMessage: z.string().nullable().optional(),
    transferState: z
      .enum(["idle", "transferring", "failedRecovering"])
      .optional()
      .nullable(),
    transferIntentId: z.string().nullable().optional(),
  })
  .passthrough();

export const transferTerminalTabIntentSchema = z
  .object({
    tab: workspaceTerminalTabSchema,
    wasActive: z.boolean(),
  })
  .passthrough();

export function isTransferTerminalTabIntent(
  intent: WorkspaceWindowIntentRecord,
): intent is WorkspaceWindowIntentRecord & {
  kind: "transferTerminalTab";
  payload: TransferTerminalTabIntentPayload;
} {
  if (intent.kind !== "transferTerminalTab") {
    return false;
  }
  return transferTerminalTabIntentSchema.safeParse(intent.payload).success;
}

export function isTransferExistingTerminalLaunchContext(
  context: WorkspaceWindowLaunchContext | null,
): context is Extract<WorkspaceWindowLaunchContext, { kind: "transferExistingTerminal" }> {
  return context?.kind === "transferExistingTerminal";
}
