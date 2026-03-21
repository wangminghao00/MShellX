import { useCallback } from "react";
import { toast } from "sonner";
import type { WorkspaceTerminalTab } from "@models/workspace/workspace-model";
import { getWorkspaceSessionDescriptor } from "@models/workspace/workspace-session";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import type { TranslateFn } from "@i18n/messages";

type TerminalTab = WorkspaceTerminalTab;

type UseWorkspaceTerminalActionsArgs = {
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  setTerminals: (
    updater: TerminalTab[] | ((prev: TerminalTab[]) => TerminalTab[]),
  ) => void;
  setActiveTerminalId: (id: number | null) => void;
  createLauncherTab: () => number;
  disconnect: (sessionId: string) => Promise<void>;
  reconnect: (sessionId: string) => Promise<string>;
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
  setTerminals,
  setActiveTerminalId,
  createLauncherTab,
  disconnect,
  reconnect,
  connectToTerminal,
  refreshTerminalWorkingDirectory,
  t,
}: UseWorkspaceTerminalActionsArgs) {
  const openHomeCard = useCallback(() => {
    createLauncherTab();
  }, [createLauncherTab]);

  const closeTerminalIds = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const removableTerminals = terminals.filter(
        (terminal) =>
          idSet.has(terminal.id) && terminal.transferState !== "transferring",
      );
      if (removableTerminals.length === 0) return;
      const removableIdSet = new Set(removableTerminals.map((terminal) => terminal.id));
      const sessionsToClose = removableTerminals
        .filter((terminal) => Boolean(getWorkspaceSessionDescriptor(terminal)))
        .map((terminal) => getWorkspaceSessionDescriptor(terminal))
        .filter((value): value is NonNullable<typeof value> => Boolean(value))
        .map((session) => session.sessionId);

      if (sessionsToClose.length > 0) {
        await Promise.allSettled(
          sessionsToClose.map((sessionId) => disconnect(sessionId)),
        );
      }

      // Use an updater function so we operate on the latest state rather
      // than a potentially stale closure snapshot.  This prevents a race
      // with commitTransferredTab (which also uses an updater) from
      // overwriting each other's results.
      let nextTerminals: TerminalTab[] = [];
      setTerminals((prev) => {
        nextTerminals = prev.filter((terminal) => !removableIdSet.has(terminal.id));
        return nextTerminals;
      });

      if (activeTerminalId !== null && idSet.has(activeTerminalId)) {
        setActiveTerminalId(nextTerminals.length > 0 ? nextTerminals[0]!.id : null);
      }
    },
    [activeTerminalId, disconnect, setActiveTerminalId, setTerminals, terminals],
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
      if (!target || target.transferState === "transferring") return;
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

    setTerminals((prev) =>
      prev.map((terminal) =>
        terminal.id === active.id
          ? { ...terminal, status: "connecting", errorMessage: null }
          : terminal,
      ),
    );

    try {
      const activeSession = getWorkspaceSessionDescriptor(active);
      if (!activeSession) {
        await connectToTerminal(active.nodeId, active.nodeName, active.nodeIp);
        toast.success(t("workspace.sessionReconnected"));
        return;
      }

      const nextSessionId = await reconnect(activeSession.sessionId);
      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === active.id
            ? {
                ...terminal,
                terminalSessionId: activeSession.sessionType === "terminal"
                  ? nextSessionId
                  : undefined,
                runtimeSessionId: activeSession.sessionType === "desktop"
                  ? nextSessionId
                  : undefined,
                status: "connected",
                errorMessage: null,
              }
            : terminal,
        ),
      );
      if (hasWorkspaceProtocolCapability(active.protocol, "workingDirectory")) {
        void refreshTerminalWorkingDirectory(active.id, nextSessionId).catch(
          () => undefined,
        );
      }
      toast.success(t("workspace.sessionReconnected"));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("workspace.sessionReconnectFailed");
      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === active.id
            ? { ...terminal, status: "error", errorMessage: message }
            : terminal,
        ),
      );
      toast.error(message);
    }
  }, [
    activeTerminalId,
    connectToTerminal,
    reconnect,
    refreshTerminalWorkingDirectory,
    setTerminals,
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
    const activeSession = getWorkspaceSessionDescriptor(active);
    if (!activeSession) {
      toast.info(t("workspace.noActiveSession"));
      return;
    }

    try {
      await disconnect(activeSession.sessionId);
      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === active.id
            ? {
                ...terminal,
                terminalSessionId: undefined,
                runtimeSessionId: undefined,
                status: "disconnected",
                errorMessage: null,
              }
            : terminal,
        ),
      );
      toast.success(t("workspace.sessionDisconnected"));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : t("workspace.sessionDisconnectFailed");
      toast.error(message);
    }
  }, [activeTerminalId, disconnect, setTerminals, t, terminals]);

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
