"use client";

import { useEffect } from "react";
import { toast } from "@components/ui/notify";
import { useI18n } from "@hooks/app/use-i18n";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  isTransferExistingTerminalLaunchContext,
  isTransferTerminalTabIntent,
} from "@models/workspace/workspace-window-intents";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { useWorkspaceLaunchStore } from "@stores/workspace/use-workspace-launch-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";

type AbortWorkspaceWindowIntentFn =
  typeof import("@services/api/workspace-windows").abortWorkspaceWindowIntent;

export function useWorkspaceWindowIntentBootstrap({
  active,
  connectToTerminal,
}: {
  active: boolean;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
}) {
  const { t } = useI18n();
  const ready = useWorkspaceLaunchStore((state) => state.ready);
  const consumed = useWorkspaceLaunchStore((state) => state.consumed);
  const launchContext = useWorkspaceLaunchStore((state) => state.context);
  const consumeLaunchContext = useWorkspaceLaunchStore(
    (state) => state.consumeLaunchContext,
  );
  const clearLaunchContext = useWorkspaceLaunchStore(
    (state) => state.clearLaunchContext,
  );
  const replaceWorkspaceState = useWorkspaceStore(
    (state) => state.replaceWorkspaceState,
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

        let abortWorkspaceWindowIntent:
          | AbortWorkspaceWindowIntentFn
          | null = null;
        try {
          const workspaceWindowsApi = await import("@services/api/workspace-windows");
          abortWorkspaceWindowIntent = workspaceWindowsApi.abortWorkspaceWindowIntent;
          const intent = ensureApiValue(
            await workspaceWindowsApi.claimWorkspaceWindowIntent({ intentId: transferId }),
          );
          if (cancelled) {
            return;
          }
          if (intent.status === "aborted") {
            toast.error(
              intent.reason ?? t("workspace.transferUnavailable"),
            );
            clearLaunchContext();
            return;
          }
          if (!isTransferTerminalTabIntent(intent)) {
            throw new Error(t("workspaceTransfer.invalidPayload"));
          }

          const restoredTab: WorkspaceTerminalTab = {
            ...intent.payload.tab,
            transferState: "idle",
            transferIntentId: null,
            uiPaused: false,
          };
          replaceWorkspaceState([restoredTab], restoredTab.id);
          ensureApiValue(await workspaceWindowsApi.commitWorkspaceWindowIntent({ intentId: transferId }));
          consumeLaunchContext();
          return;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!cancelled) {
            toast.error(message);
          }
          if (abortWorkspaceWindowIntent) {
            void abortWorkspaceWindowIntent({
              intentId: transferId,
              reason: message,
            }).catch(() => undefined);
          }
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
    replaceWorkspaceState,
    t,
  ]);
}

