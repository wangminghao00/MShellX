"use client";

import { useCallback, useEffect, useMemo } from "react";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";
import type { TerminalHandle } from "@components/terminal/terminal-view";
import type { TerminalTab } from "@models/workspace/workspace-right-panel-types";
import type { TranslateFn } from "@i18n/messages";

function searchStatesEqual(
  left: NonNullable<TerminalTab["search"]>,
  right: NonNullable<TerminalTab["search"]>,
) {
  return (
    left.query === right.query &&
    left.activeMatchIndex === right.activeMatchIndex &&
    left.matchCount === right.matchCount &&
    left.isOpen === right.isOpen
  );
}

type Args = {
  active: boolean;
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  setTerminals: React.Dispatch<React.SetStateAction<TerminalTab[]>>;
  t: TranslateFn;
  getTerminalHandle: (terminalId: number | null | undefined) => TerminalHandle | null;
  refreshTerminalWorkingDirectory: (
    terminalId: number,
    sessionIdOverride?: string,
  ) => Promise<void>;
};

export function useWorkspaceRightPanelSession({
  active,
  terminals,
  activeTerminalId,
  setTerminals,
  t,
  getTerminalHandle,
  refreshTerminalWorkingDirectory,
}: Args) {
  const allTransfers = useSftpTransferStore((state) => state.transfers);

  const activeTerminal =
    activeTerminalId !== null
      ? (terminals.find((terminal) => terminal.id === activeTerminalId) ?? terminals[0] ?? null)
      : (terminals[0] ?? null);
  const activeTabIsLauncher = activeTerminal?.kind === "launcher";
  const activeSearchState = activeTerminal?.search ?? {
    query: "",
    activeMatchIndex: 0,
    matchCount: 0,
    isOpen: false,
  };

  const updateTerminalSearch = useCallback(
    (
      terminalId: number,
      updater: (
        search: NonNullable<TerminalTab["search"]>,
      ) => NonNullable<TerminalTab["search"]>,
    ) => {
      setTerminals((prev) => {
        let changed = false;
        const next = prev.map((terminal) => {
          if (terminal.id !== terminalId) {
            return terminal;
          }

          const currentSearch = terminal.search ?? {
            query: "",
            activeMatchIndex: 0,
            matchCount: 0,
            isOpen: false,
          };
          const nextSearch = updater(currentSearch);
          if (searchStatesEqual(currentSearch, nextSearch)) {
            return terminal;
          }

          changed = true;
          return {
            ...terminal,
            search: nextSearch,
          };
        });

        return changed ? next : prev;
      });
    },
    [setTerminals],
  );

  const updateActiveSearch = useCallback(
    (
      updater: (
        search: NonNullable<TerminalTab["search"]>,
      ) => NonNullable<TerminalTab["search"]>,
    ) => {
      if (!activeTerminal) return;
      updateTerminalSearch(activeTerminal.id, updater);
    },
    [activeTerminal, updateTerminalSearch],
  );

  const handleTerminalSearchResultsChange = useCallback(
    (
      terminalId: number,
      payload: {
        activeMatchIndex: number;
        matchCount: number;
      },
    ) => {
      updateTerminalSearch(terminalId, (search) => ({
        ...search,
        activeMatchIndex: payload.activeMatchIndex,
        matchCount: payload.matchCount,
      }));
    },
    [updateTerminalSearch],
  );

  const toggleTerminalSearch = useCallback(() => {
    updateActiveSearch((search) => ({
      ...search,
      isOpen: !search.isOpen,
      query: !search.isOpen ? search.query : "",
      activeMatchIndex: 0,
      matchCount: 0,
    }));
  }, [updateActiveSearch]);

  const handleTerminalSessionMissing = useCallback(
    (sessionId: string, message: string) => {
      const fallbackMessage = message.includes("Session not found")
        ? t("workspace.shellSessionExpired")
        : message;

      setTerminals((prev) => {
        let changed = false;
        const next = prev.map((terminal) => {
          if (getWorkspaceTerminalSessionId(terminal) !== sessionId) {
            return terminal;
          }

          changed = true;
          return {
            ...terminal,
            status: "error" as const,
            errorMessage: fallbackMessage,
            search: terminal.search
              ? {
                  ...terminal.search,
                  isOpen: false,
                  query: "",
                  activeMatchIndex: 0,
                  matchCount: 0,
                }
              : terminal.search,
          };
        });

        return changed ? next : prev;
      });
    },
    [setTerminals, t],
  );

  const activeConnection =
    activeTerminal &&
    activeTerminal.transferState !== "transferring" &&
    activeTerminal.kind !== "launcher" &&
    hasWorkspaceProtocolCapability(activeTerminal.protocol, "fileTransfer")
      ? {
          id: activeTerminal.nodeId,
          name: activeTerminal.nodeName,
          ip: activeTerminal.nodeIp,
          sessionId: getWorkspaceTerminalSessionId(activeTerminal) ?? undefined,
          cwdPath: activeTerminal.cwdPath,
          status: activeTerminal.status,
        }
      : null;

  const scriptSessionTargets = useMemo(
    () =>
      terminals
        .filter(
          (terminal) =>
            hasWorkspaceProtocolCapability(terminal.protocol, "fileTransfer") &&
            Boolean(getWorkspaceTerminalSessionId(terminal)),
        )
        .map((terminal) => ({
          sessionId: getWorkspaceTerminalSessionId(terminal) as string,
          label: terminal.nodeName,
        })),
    [terminals],
  );

  const hasActiveTransfers = useMemo(() => {
    if (!hasWorkspaceProtocolCapability(activeTerminal?.protocol, "fileTransfer")) {
      return false;
    }
    const sessionId = getWorkspaceTerminalSessionId(activeTerminal);
    if (!sessionId) return false;
    return allTransfers.some((item) => item.sessionId === sessionId && item.status === "running");
  }, [activeTerminal, allTransfers]);

  const activeCommandHistory = activeTerminal?.commandHistory ?? [];

  const recordActiveTerminalCommand = useCallback(
    (command: string) => {
      const trimmed = command.trim();
      if (!activeTerminal || activeTerminal.kind === "launcher" || !trimmed) {
        return;
      }

      setTerminals((prev) =>
        prev.map((terminal) => {
          if (terminal.id !== activeTerminal.id) {
            return terminal;
          }

          const nextEntry = {
            id: `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
            command: trimmed,
            recordedAt: Date.now(),
          };
          const history = terminal.commandHistory ?? [];
          const deduped = history.filter((item) => item.command !== trimmed);
          return {
            ...terminal,
            commandHistory: [nextEntry, ...deduped].slice(0, 50),
          };
        }),
      );
    },
    [activeTerminal, setTerminals],
  );

  const handleActiveTerminalPwdCommand = useCallback(() => {
    if (!activeTerminal || activeTerminal.kind === "launcher") {
      return;
    }

    const sessionId = getWorkspaceTerminalSessionId(activeTerminal);
    if (!sessionId) {
      return;
    }

    void refreshTerminalWorkingDirectory(activeTerminal.id, sessionId).catch(
      () => undefined,
    );
  }, [activeTerminal, refreshTerminalWorkingDirectory]);

  const handleActiveTerminalCdCommand = useCallback(
    (targetPath: string | null) => {
      if (!activeTerminal || activeTerminal.kind === "launcher" || !targetPath) {
        return;
      }

      setTerminals((prev) =>
        prev.map((terminal) =>
          terminal.id === activeTerminal.id
            ? {
                ...terminal,
                cwdPath: targetPath,
                homePath: terminal.homePath ?? targetPath,
              }
            : terminal,
        ),
      );
    },
    [activeTerminal, setTerminals],
  );

  const copyActiveTerminalSelection = useCallback(() => {
    getTerminalHandle(activeTerminal?.id)?.copySelection();
    getTerminalHandle(activeTerminal?.id)?.focusTerminal();
  }, [activeTerminal?.id, getTerminalHandle]);

  const pasteToActiveTerminal = useCallback(() => {
    getTerminalHandle(activeTerminal?.id)?.pasteClipboard();
    getTerminalHandle(activeTerminal?.id)?.focusTerminal();
  }, [activeTerminal?.id, getTerminalHandle]);

  const applyHistoryCommand = useCallback(
    (command: string, submit = false) => {
      getTerminalHandle(activeTerminal?.id)?.applyHistoryCommand(command, submit);
      getTerminalHandle(activeTerminal?.id)?.focusTerminal();
    },
    [activeTerminal?.id, getTerminalHandle],
  );

  useEffect(() => {
    setTerminals((prev) => {
      let changed = false;
      const next = prev.map((terminal) => {
        const isActiveTab = active && terminal.id === activeTerminalId;
        const nextViewerAttached = terminal.kind === "desktop" && isActiveTab;
        if (terminal.viewerAttached === nextViewerAttached) {
          return terminal;
        }
        changed = true;
        return {
          ...terminal,
          viewerAttached: nextViewerAttached,
        };
      });
      return changed ? next : prev;
    });
  }, [active, activeTerminalId, setTerminals]);

  return {
    activeTerminal,
    activeTabIsLauncher,
    activeSearchState,
    updateActiveSearch,
    toggleTerminalSearch,
    handleTerminalSearchResultsChange,
    handleTerminalSessionMissing,
    activeConnection,
    scriptSessionTargets,
    hasActiveTransfers,
    activeCommandHistory,
    recordActiveTerminalCommand,
    handleActiveTerminalCdCommand,
    handleActiveTerminalPwdCommand,
    copyActiveTerminalSelection,
    pasteToActiveTerminal,
    applyHistoryCommand,
  };
}
