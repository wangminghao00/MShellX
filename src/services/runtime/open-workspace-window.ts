"use client";

import { spawnDetachedWorkspaceWindow } from "@services/runtime/workspace-detach-open-coordinator";

export async function spawnWorkspaceProcessForTransfer(params: {
  transferId: string;
  launchFailureMessage: string;
}) {
  await spawnDetachedWorkspaceWindow({
    dedupeKey: `transfer:${params.transferId}`,
    launchContext: {
      kind: "transferExistingTerminal",
      transferId: params.transferId,
    },
    launchFailureMessage: params.launchFailureMessage,
  });
}

export async function spawnWorkspaceProcessForConnection(params: {
  connectionId: string;
  nodeName: string;
  nodeIp?: string | null;
  launchFailureMessage: string;
}) {
  await spawnDetachedWorkspaceWindow({
    dedupeKey: `connection:${params.connectionId}`,
    launchContext: {
      kind: "openConnectionInNewProcess",
      connectionId: params.connectionId,
      nodeName: params.nodeName,
      nodeIp: params.nodeIp ?? null,
    },
    launchFailureMessage: params.launchFailureMessage,
  });
}
