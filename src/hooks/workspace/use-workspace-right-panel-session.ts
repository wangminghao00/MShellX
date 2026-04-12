"use client";

import { useCallback, useMemo } from "react";
import { toast } from "@components/ui/notify";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import {
  getWorkspaceTerminalSessionId,
  getWorkspaceTransferSessionId,
} from "@models/workspace/workspace-session";
import { useHasRunningSftpTransfers } from "@hooks/runtime/use-sftp-transfer-state";
import type { TerminalHandle } from "@components/terminal/terminal-view";
import type { TerminalTab } from "@models/workspace/workspace-right-panel-types";
import type { TranslateFn } from "@i18n/messages";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";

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
  terminals: TerminalTab[];
  activeTerminalId: number | null;
  t: TranslateFn;
  getTerminalHandle: (terminalId: number | null | undefined) => TerminalHandle | null;
};

export function useWorkspaceRightPanelSession({
  terminals,
  activeTerminalId,
  t,
  getTerminalHandle,
}: Args) {
  const patchWorkspaceTerminal = useWorkspaceStore(
    (state) => state.patchWorkspaceTerminal,
  );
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
      patchWorkspaceTerminal(terminalId, (terminal) => {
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

        return {
          ...terminal,
          search: nextSearch,
        };
      });
    },
    [patchWorkspaceTerminal],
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

      const target = terminals.find(
        (terminal) => getWorkspaceTerminalSessionId(terminal) === sessionId,
      );
      if (!target) {
        return;
      }
      patchWorkspaceTerminal(target.id, (terminal) => ({
        ...terminal,
        status:
          terminal.status === "closing" || terminal.status === "close_failed"
            ? terminal.status
            : ("error" as const),
        errorMessage:
          terminal.status === "closing" || terminal.status === "close_failed"
            ? (terminal.errorMessage ?? fallbackMessage)
            : fallbackMessage,
        search: terminal.search
          ? {
              ...terminal.search,
              isOpen: false,
              query: "",
              activeMatchIndex: 0,
              matchCount: 0,
            }
          : terminal.search,
      }));
    },
    [patchWorkspaceTerminal, terminals, t],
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
          terminalSessionId:
            getWorkspaceTerminalSessionId(activeTerminal) ?? undefined,
          transferSessionId:
            getWorkspaceTransferSessionId(activeTerminal) ?? undefined,
          cwdPath: activeTerminal.cwdPath,
          cwdSyncVersion: activeTerminal.cwdSyncVersion,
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

  const activeTransferSessionId =
    hasWorkspaceProtocolCapability(activeTerminal?.protocol, "fileTransfer")
      ? (getWorkspaceTransferSessionId(activeTerminal) ?? null)
      : null;
  const hasActiveTransfers = useHasRunningSftpTransfers(
    activeTransferSessionId ?? undefined,
  );

  const activeCommandHistory = activeTerminal?.commandHistory ?? [];

  const recordActiveTerminalCommand = useCallback(
    (command: string) => {
      const trimmed = command.trim();
      if (!activeTerminal || activeTerminal.kind === "launcher" || !trimmed) {
        return;
      }

      patchWorkspaceTerminal(activeTerminal.id, (terminal) => {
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
      });
    },
    [activeTerminal, patchWorkspaceTerminal],
  );

  const handleActiveTerminalPwdCommand = useCallback(
    (currentPath: string) => {
      if (!activeTerminal || activeTerminal.kind === "launcher") {
        return;
      }

      const normalizedPath = currentPath.trim();
      if (!normalizedPath) {
        return;
      }

      patchWorkspaceTerminal(activeTerminal.id, (terminal) => ({
        ...terminal,
        cwdPath: normalizedPath,
        cwdSyncVersion: Date.now(),
        homePath: terminal.homePath ?? normalizedPath,
      }));
      window.setTimeout(() => {
        getTerminalHandle(activeTerminal.id)?.focusTerminal();
      }, 0);
    },
    [activeTerminal, getTerminalHandle, patchWorkspaceTerminal],
  );

  const handleActiveTerminalCdCommand = useCallback(
    (targetPath: string | null) => {
      if (!activeTerminal || activeTerminal.kind === "launcher" || !targetPath) {
        return;
      }

      patchWorkspaceTerminal(activeTerminal.id, (terminal) => ({
        ...terminal,
        cwdPath: targetPath,
        cwdSyncVersion: Date.now(),
        homePath: terminal.homePath ?? targetPath,
      }));
      window.setTimeout(() => {
        getTerminalHandle(activeTerminal.id)?.focusTerminal();
      }, 0);
    },
    [activeTerminal, getTerminalHandle, patchWorkspaceTerminal],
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

  const deleteHistoryEntry = useCallback(
    (entryId: string) => {
      if (!activeTerminal || activeTerminal.kind === "launcher") {
        return;
      }

      patchWorkspaceTerminal(activeTerminal.id, (terminal) => ({
        ...terminal,
        commandHistory: (terminal.commandHistory ?? []).filter(
          (entry) => entry.id !== entryId,
        ),
      }));
    },
    [activeTerminal, patchWorkspaceTerminal],
  );

  const clearCommandHistory = useCallback(() => {
    if (!activeTerminal || activeTerminal.kind === "launcher") {
      return;
    }

    patchWorkspaceTerminal(activeTerminal.id, (terminal) => ({
      ...terminal,
      commandHistory: [],
    }));
    toast.success(t("workspace.historyCleared"));
  }, [activeTerminal, patchWorkspaceTerminal, t]);

  const copyHistoryCommand = useCallback(
    async (command: string) => {
      try {
        await navigator.clipboard.writeText(command);
        toast.success(t("workspaceFiles.commandCopied"));
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : t("workspaceFiles.commandCopyFailed"),
        );
      }
    },
    [t],
  );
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
    deleteHistoryEntry,
    clearCommandHistory,
    copyHistoryCommand,
  };
}
