"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ClipboardCopy,
  History,
  Search,
  SendHorizonal,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@components/ui/dialog";
import type { WorkspaceCommandHistoryEntry } from "@models/workspace/workspace-model";

const CONTEXT_MENU_MARGIN = 12;
const CONTEXT_MENU_WIDTH = 160;
const CONTEXT_MENU_HEIGHT = 76;

function getViewportConstrainedPosition(x: number, y: number) {
  if (typeof window === "undefined") {
    return { left: x, top: y };
  }

  const maxLeft = Math.max(
    CONTEXT_MENU_MARGIN,
    window.innerWidth - CONTEXT_MENU_WIDTH - CONTEXT_MENU_MARGIN,
  );
  const maxTop = Math.max(
    CONTEXT_MENU_MARGIN,
    window.innerHeight - CONTEXT_MENU_HEIGHT - CONTEXT_MENU_MARGIN,
  );

  return {
    left: Math.min(Math.max(x, CONTEXT_MENU_MARGIN), maxLeft),
    top: Math.min(Math.max(y, CONTEXT_MENU_MARGIN), maxTop),
  };
}

type WorkspaceCommandHistoryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  commandHistory: WorkspaceCommandHistoryEntry[];
  onApplyHistoryCommand?: (command: string, submit?: boolean) => void;
  onDeleteHistoryEntry?: (entryId: string) => void;
  onClearCommandHistory?: () => void;
  onCopyHistoryCommand?: (command: string) => Promise<void> | void;
  connectionName?: string;
  connectionIp?: string;
};

export function WorkspaceCommandHistoryDialog({
  open,
  onOpenChange,
  t,
  commandHistory,
  onApplyHistoryCommand,
  onDeleteHistoryEntry,
  onClearCommandHistory,
  onCopyHistoryCommand,
  connectionName,
  connectionIp,
}: WorkspaceCommandHistoryDialogProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: WorkspaceCommandHistoryEntry;
  } | null>(null);

  const labels = useMemo(
    () => ({
      title: t("workspaceFiles.terminalHistory"),
      empty: t("workspaceFiles.historyEmpty"),
      noMatch: t("workspaceFiles.noMatchingHistory"),
      run: t("workspaceFiles.runCommand"),
      copy: t("workspaceFiles.copyCommand"),
      clearHistory: t("workspaceFiles.clearHistoryAction"),
      deleteHistory: t("workspaceFiles.deleteHistoryAction"),
      searchPlaceholder: t("workspaceFiles.historySearchPlaceholder"),
      searchResults: t("workspaceFiles.historySearchResults", {
        count: 0,
        total: 0,
      }),
    }),
    [t],
  );

  const subtitle = connectionName && connectionIp
    ? `${connectionName} / ${connectionIp}`
    : connectionName || connectionIp || "-";
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredHistory = useMemo(
    () =>
      normalizedQuery
        ? commandHistory.filter((entry) =>
            entry.command.toLowerCase().includes(normalizedQuery),
          )
        : commandHistory,
    [commandHistory, normalizedQuery],
  );

  useEffect(() => {
    if (!contextMenu) {
      return;
    }

    const closeMenu = () => setContextMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setContextMenu(null);
      }
    };

    window.addEventListener("mousedown", closeMenu);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [contextMenu]);

  const handleApply = (command: string, submit = false) => {
    onApplyHistoryCommand?.(command, submit);
    handleDialogChange(false);
  };

  const handleCopyCommand = async (command: string) => {
    await onCopyHistoryCommand?.(command);
    setContextMenu(null);
  };

  const handleDialogChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSearchQuery("");
      setContextMenu(null);
    }
    onOpenChange(nextOpen);
  };

  const searchSummary = t("workspaceFiles.historySearchResults", {
    count: filteredHistory.length,
    total: commandHistory.length,
  });

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogChange}>
        <DialogContent
          showClose={false}
          className="app-surface-overlay max-w-none overflow-hidden rounded-[18px] p-0 text-[color:var(--theme-text-primary)]"
          style={{
            width: "calc((100vw - 2rem) / 2)",
            maxWidth: "calc((100vw - 2rem) / 2)",
            height: "34.666rem",
          }}
        >
          <div className="flex h-full min-h-0 flex-col">
            <div className="border-b border-[color:var(--theme-border-primary)] px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
                    <History className="h-4 w-4 text-[var(--theme-accent-primary)]" />
                    {labels.title}
                  </DialogTitle>
                  <DialogDescription className="mt-1 truncate text-xs text-[color:var(--theme-text-secondary)]">
                    {subtitle}
                  </DialogDescription>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-[10px] text-[color:var(--theme-error)]"
                    disabled={commandHistory.length === 0 || !onClearCommandHistory}
                    onClick={onClearCommandHistory}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {labels.clearHistory}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="h-7 w-7"
                    onClick={() => handleDialogChange(false)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden px-3 py-3">
              <div className="h-full overflow-y-auto pr-1">
                {filteredHistory.length > 0 ? (
                  <div className="space-y-2">
                    {filteredHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="app-surface-dense flex items-center gap-2 rounded-lg px-2 py-2"
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setContextMenu({
                            x: event.clientX,
                            y: event.clientY,
                            entry,
                          });
                        }}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => handleApply(entry.command, false)}
                          disabled={!onApplyHistoryCommand}
                          title={entry.command}
                        >
                          <div className="truncate text-xs font-medium text-[color:var(--theme-text-primary)]">
                            {entry.command}
                          </div>
                          <div className="mt-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                            {new Date(entry.recordedAt).toLocaleTimeString()}
                          </div>
                        </button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 shrink-0 px-2 text-[10px]"
                          disabled={!onApplyHistoryCommand}
                          onClick={() => handleApply(entry.command, true)}
                        >
                          <SendHorizonal className="h-3.5 w-3.5" />
                          {labels.run}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center px-2 text-center text-xs text-[color:var(--theme-text-secondary)]">
                    {normalizedQuery ? labels.noMatch : labels.empty}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-[color:var(--theme-border-primary)] px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={labels.searchPlaceholder}
                  size="sm"
                  leftIcon={<Search className="h-3.5 w-3.5" />}
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="h-8 w-8 shrink-0"
                  onClick={() => setSearchQuery("")}
                  disabled={!searchQuery.trim()}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="mt-2 text-[10px] text-[color:var(--theme-text-secondary)]">
                {searchSummary}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {contextMenu && typeof document !== "undefined"
        ? createPortal(
            <div
              className="app-surface-floating fixed z-[80] min-w-36 rounded-xl p-1.5"
              style={getViewportConstrainedPosition(contextMenu.x, contextMenu.y)}
              onMouseDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs"
                onClick={() => void handleCopyCommand(contextMenu.entry.command)}
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                {labels.copy}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start px-2 text-xs text-[color:var(--theme-error)]"
                onClick={() => {
                  onDeleteHistoryEntry?.(contextMenu.entry.id);
                  setContextMenu(null);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {labels.deleteHistory}
              </Button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
