"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  abortWorkspaceWindowIntent,
  claimWorkspaceWindowIntent,
  commitWorkspaceWindowIntent,
} from "@services/api/workspace-windows";
import {
  isTransferExistingTerminalLaunchContext,
  isTransferTerminalTabIntent,
} from "@models/workspace/workspace-window-intents";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";

export function useWorkspaceWindowIntentBootstrap({
  active,
  setTerminals,
  setActiveTerminalId,
  connectToTerminal,
}: {
  active: boolean;
  setTerminals: (
    updater:
      | WorkspaceTerminalTab[]
      | ((prev: WorkspaceTerminalTab[]) => WorkspaceTerminalTab[]),
  ) => void;
  setActiveTerminalId: (id: number | null) => void;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
}) {
  const ready = useWorkspaceLaunchStore((state) => state.ready);
  const consumed = useWorkspaceLaunchStore((state) => state.consumed);
  const launchContext = useWorkspaceLaunchStore((state) => state.context);
  const consumeLaunchContext = useWorkspaceLaunchStore(
    (state) => state.consumeLaunchContext,
  );
  const clearLaunchContext = useWorkspaceLaunchStore(
    (state) => state.clearLaunchContext,
  );

  useEffect(() => {
    if (!active || !ready || consumed || !launchContext) {
      return;
    }

    let cancelled = false;
    const handleLaunchContext = async (context: NonNullable<typeof launchContext>) => {
      if (isTransferExistingTerminalLaunchContext(context)) {
        const transferId = context.transferId.trim();
        if (!transferId) {
          clearLaunchContext();
          return;
        }

        try {
          const intent = ensureApiValue(
            await claimWorkspaceWindowIntent({ intentId: transferId }),
          );
          if (cancelled) {
            return;
          }
          if (intent.status === "aborted") {
            toast.error(
              intent.reason ?? "Workspace transfer is no longer available.",
            );
            clearLaunchContext();
            return;
          }
          if (!isTransferTerminalTabIntent(intent)) {
            throw new Error("Workspace transfer payload is invalid.");
          }

          const restoredTab: WorkspaceTerminalTab = {
            ...intent.payload.tab,
            transferState: "idle",
            transferIntentId: null,
            uiPaused: false,
            viewerAttached: false,
          };
          setTerminals([restoredTab]);
          setActiveTerminalId(restoredTab.id);
          ensureApiValue(await commitWorkspaceWindowIntent({ intentId: transferId }));
          consumeLaunchContext();
          return;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!cancelled) {
            toast.error(message);
          }
          void abortWorkspaceWindowIntent({
            intentId: transferId,
            reason: message,
          }).catch(() => undefined);
          clearLaunchContext();
          return;
        }
      }

      if (context.kind === "openConnectionInNewProcess") {
        try {
          await connectToTerminal(
            context.connectionId,
            context.nodeName,
            context.nodeIp?.trim() || "",
            { duplicate: true },
          );
          consumeLaunchContext();
        } catch (error) {
          if (!cancelled) {
            toast.error(
              error instanceof Error ? error.message : String(error),
            );
          }
          clearLaunchContext();
        }
        return;
      }

      clearLaunchContext();
    };

    void handleLaunchContext(launchContext);

    return () => {
      cancelled = true;
    };
  }, [
    active,
    clearLaunchContext,
    connectToTerminal,
    consumeLaunchContext,
    consumed,
    launchContext,
    ready,
    setActiveTerminalId,
    setTerminals,
  ]);
}

