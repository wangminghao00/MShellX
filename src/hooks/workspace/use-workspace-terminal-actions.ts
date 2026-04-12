import { useCallback } from "react";
import { toast } from "@components/ui/notify";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { getWorkspaceSessionId } from "@models/workspace/workspace-session";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import type { TranslateFn } from "@i18n/messages";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceTerminalActionsArgs = {
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  createLauncherTab: () => number;
  closeWorkspace: (workspaceSessionId: string) => Promise<void>;
  disconnectTerminal: (workspaceSessionId: string) => Promise<void>;
  reconnect: (workspaceSessionId: string) => Promise<string>;
  connectToTerminal: (
    nodeId: string,
    nodeName: string,
    nodeIp: string,
    options?: { duplicate?: boolean },
  ) => Promise<void>;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
  t: TranslateFn;
};

export function useWorkspaceTerminalActions({
  terminals,
  activeTerminalId,
  createLauncherTab,
  closeWorkspace,
  disconnectTerminal,
  reconnect,
  connectToTerminal,
  refreshTerminalWorkingDirectory,
  t,
}: UseWorkspaceTerminalActionsArgs) {
  const patchWorkspaceTerminal = useWorkspaceStore(
    (state) => state.patchWorkspaceTerminal,
  );
  const removeWorkspaceTerminals = useWorkspaceStore(
    (state) => state.removeWorkspaceTerminals,
  );
  const openHomeCard = useCallback(() => {
    createLauncherTab();
  }, [createLauncherTab]);

  const closeTerminalIds = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const removableTerminals = terminals.filter(
        (terminal) =>
          idSet.has(terminal.id) &&
          terminal.transferState !== "transferring" &&
          terminal.status !== "closing",
      );
      if (removableTerminals.length === 0) return;
      const closableEntries = removableTerminals
        .map((terminal) => ({
          terminalId: terminal.id,
          sessionId: getWorkspaceSessionId(terminal),
        }))
        .filter((entry): entry is { terminalId: number; sessionId: string } =>
          Boolean(entry.sessionId),
        );
      const immediateRemovals = removableTerminals
        .filter((terminal) => !getWorkspaceSessionId(terminal))
        .map((terminal) => terminal.id);
      closableEntries.forEach((entry) => {
        patchWorkspaceTerminal(entry.terminalId, (terminal) => ({
          ...terminal,
          status: "closing",
          errorMessage: null,
        }));
      });

      const closeResults = closableEntries.length > 0
        ? await Promise.allSettled(
            closableEntries.map((entry) => closeWorkspace(entry.sessionId)),
          )
        : [];
      const closedIds = new Set(
        closableEntries
          .filter((_, index) => closeResults[index]?.status === "fulfilled")
          .map((entry) => entry.terminalId),
      );
      const failedIds = closableEntries
        .filter((_, index) => closeResults[index]?.status === "rejected")
        .map((entry) => entry.terminalId);
      const failedCount = closeResults.filter(
        (result) => result.status === "rejected",
      ).length;
      if (failedCount > 0) {
        failedIds.forEach((terminalId) => {
          patchWorkspaceTerminal(terminalId, (terminal) => ({
            ...terminal,
            status: "close_failed",
            errorMessage: t("workspace.sessionCloseFailed"),
          }));
        });
        toast.error(t("workspace.sessionCloseFailed"));
      }
      removeWorkspaceTerminals([
        ...immediateRemovals,
        ...closedIds,
      ]);
    },
    [closeWorkspace, patchWorkspaceTerminal, removeWorkspaceTerminals, t, terminals],
  );

  const closeTerminal = useCallback(async (id: number) => {
    await closeTerminalIds([id]);
  }, [closeTerminalIds]);

  const closeAllTerminals = useCallback(async () => {
    await closeTerminalIds(terminals.map((terminal) => terminal.id));
  }, [closeTerminalIds, terminals]);

  const closeLeftTerminals = useCallback(
    async (id: number) => {
      const index = terminals.findIndex((terminal) => terminal.id === id);
      if (index <= 0) return;
      const targets = terminals.slice(0, index).map((terminal) => terminal.id);
      await closeTerminalIds(targets);
    },
    [closeTerminalIds, terminals],
  );

  const closeRightTerminals = useCallback(
    async (id: number) => {
      const index = terminals.findIndex((terminal) => terminal.id === id);
      if (index < 0 || index >= terminals.length - 1) return;
      const targets = terminals.slice(index + 1).map((terminal) => terminal.id);
      await closeTerminalIds(targets);
    },
    [closeTerminalIds, terminals],
  );

  const duplicateTerminal = useCallback(
    async (id: number) => {
      const target = terminals.find((terminal) => terminal.id === id);
      if (
        !target ||
        target.transferState === "transferring" ||
        target.status === "closing"
      ) {
        return;
      }
      await connectToTerminal(target.nodeId, target.nodeName, target.nodeIp, {
        duplicate: true,
      });
    },
    [connectToTerminal, terminals],
  );

  const reconnectActiveTerminal = useCallback(async () => {
    const active = terminals.find((terminal) => terminal.id === activeTerminalId);
    if (!active) {
      toast.info(t("workspace.noActiveSession"));
      return;
    }
    if (active.transferState === "transferring") {
      toast.info(t("workspace.sessionTransferInProgress"));
      return;
    }
    if (active.status === "closing") {
      toast.info(t("workspace.sessionClosingInProgress"));
      return;
    }

    patchWorkspaceTerminal(active.id, (terminal) => ({
      ...terminal,
      status: "connecting",
      errorMessage: null,
    }));

    try {
      const workspaceSessionId = getWorkspaceSessionId(active);
      if (!workspaceSessionId) {
        await connectToTerminal(active.nodeId, active.nodeName, active.nodeIp);
        return;
      }

      const nextSessionId = await reconnect(workspaceSessionId);
      patchWorkspaceTerminal(active.id, (terminal) => ({
        ...terminal,
        terminalSessionId: nextSessionId,
        status: "connected",
        errorMessage: null,
      }));
      if (hasWorkspaceProtocolCapability(active.protocol, "workingDirectory")) {
        void refreshTerminalWorkingDirectory(active.id, nextSessionId).catch(
          () => undefined,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("workspace.sessionReconnectFailed");
      patchWorkspaceTerminal(active.id, (terminal) => ({
        ...terminal,
        status: "error",
        errorMessage: message,
      }));
      toast.error(message);
    }
  }, [
    activeTerminalId,
    connectToTerminal,
    reconnect,
    refreshTerminalWorkingDirectory,
    patchWorkspaceTerminal,
    t,
    terminals,
  ]);

  const disconnectActiveTerminal = useCallback(async () => {
    const active = terminals.find((terminal) => terminal.id === activeTerminalId);
    if (!active) {
      toast.info(t("workspace.noActiveSession"));
      return;
    }
    if (active.transferState === "transferring") {
      toast.info(t("workspace.sessionTransferInProgress"));
      return;
    }
    if (active.status === "closing") {
      toast.info(t("workspace.sessionClosingInProgress"));
      return;
    }
    const workspaceSessionId = getWorkspaceSessionId(active);
    if (!workspaceSessionId) {
      toast.info(t("workspace.noActiveSession"));
      return;
    }

    try {
      await disconnectTerminal(workspaceSessionId);
      patchWorkspaceTerminal(active.id, (terminal) => ({
        ...terminal,
        terminalSessionId: undefined,
        status: "disconnected",
        errorMessage: null,
      }));
      toast.info(t("workspaceTerminals.terminalOnlyDisconnected"));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("workspace.sessionDisconnectFailed");
      toast.error(message);
    }
  }, [activeTerminalId, disconnectTerminal, patchWorkspaceTerminal, t, terminals]);

  return {
    openHomeCard,
    closeTerminal,
    duplicateTerminal,
    closeAllTerminals,
    closeLeftTerminals,
    closeRightTerminals,
    reconnectActiveTerminal,
    disconnectActiveTerminal,
  };
}
