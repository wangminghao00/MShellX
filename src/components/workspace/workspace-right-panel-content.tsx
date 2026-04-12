"use client";

import dynamic from "next/dynamic";
import type { MouseEvent as ReactMouseEvent, MutableRefObject, ReactNode } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { Button } from "@components/ui/button";
import type { TerminalHandle } from "@components/terminal/terminal-view-types";
import { cn } from "@utils/cn";
import { isTerminalProtocol } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import type {
  ConnectionTreeNode,
  RecentConnection,
  TerminalTab,
  TranslateFn,
} from "@models/workspace/workspace-right-panel-types";
import { FILE_PANEL_HEIGHT_COLLAPSED } from "@models/workspace/workspace-right-panel-types";

const WorkspaceHomeCard = dynamic(
  () => import("./workspace-home-card").then((mod) => mod.WorkspaceHomeCard),
  { ssr: false, loading: () => null },
);

const WorkspaceFilePanel = dynamic(
  () => import("./workspace-file-panel").then((mod) => mod.WorkspaceFilePanel),
  { ssr: false, loading: () => null },
);

const TerminalViewLazy = dynamic(
  () => import("@components/terminal/terminal-view-lazy").then((mod) => mod.TerminalViewLazy),
  { ssr: false, loading: () => null },
);

function buildTerminalFallbackContent(
  terminal: TerminalTab,
  t: TranslateFn,
) {
  const lines: string[] = [];
  switch (terminal.status) {
    case "connecting":
      lines.push(t("workspaceRightPanel.fallbackConnecting"));
      break;
    case "reconnecting":
      lines.push(t("workspaceRightPanel.fallbackReconnecting"));
      break;
    case "closing":
      lines.push(t("workspaceRightPanel.fallbackClosing"));
      break;
    case "close_failed":
      lines.push(t("workspaceRightPanel.fallbackCloseFailed"));
      break;
    case "disconnected":
      lines.push(t("workspaceRightPanel.fallbackDisconnected"));
      break;
    case "error":
      lines.push(t("workspaceRightPanel.fallbackError"));
      break;
    default:
      lines.push(t("workspaceRightPanel.fallbackUnavailable"));
      break;
  }
  const detail = terminal.errorMessage?.trim();
  if (detail) {
    lines.push(t("workspaceRightPanel.fallbackReason", { detail }));
  }
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

type WorkspaceRightPanelContentProps = {
  active: boolean;
  t: TranslateFn;
  showHomeCard: boolean;
  innerContainerRef: MutableRefObject<HTMLDivElement | null>;
  innerLeftWidth: number;
  startInnerResize: (event: ReactMouseEvent<HTMLDivElement>) => void;
  isInnerResizing: boolean;
  connectionSearch: string;
  setConnectionSearch: (value: string) => void;
  recentSearch: string;
  setRecentSearch: (value: string) => void;
  normalizedConnectionSearch: string;
  filteredConnections: ConnectionTreeNode | null;
  renderTreeNode: (
    node: ConnectionTreeNode,
    level?: number,
    forceExpand?: boolean,
  ) => ReactNode;
  filteredRecentConnections: RecentConnection[];
  onDetachConnection: (connection: {
    id: string;
    name: string;
    ip?: string;
    protocol?: ConnectionTreeNode["protocol"];
  }) => Promise<boolean>;
  onConnectRecent: (connection: RecentConnection) => void;
  onDeleteRecent: (connection: RecentConnection) => void;
  onClearRecent: () => void;
  fileSplitContainerRef: MutableRefObject<HTMLDivElement | null>;
  filePanelHeight: number | null;
  filePanelCollapsed: boolean;
  isFileResizing: boolean;
  startFileResize: (event: ReactMouseEvent<HTMLDivElement>) => void;
  toggleFilePanelCollapsed: () => void;
  activeTerminal: TerminalTab | null;
  activeTabIsLauncher: boolean;
  activeSearchState: {
    query: string;
    activeMatchIndex: number;
    matchCount: number;
    isOpen: boolean;
  };
  updateActiveSearch: (
    updater: (search: {
      query: string;
      activeMatchIndex: number;
      matchCount: number;
      isOpen: boolean;
    }) => {
      query: string;
      activeMatchIndex: number;
      matchCount: number;
      isOpen: boolean;
    },
  ) => void;
  getTerminalHandle: (terminalId: number | null | undefined) => TerminalHandle | null;
  setTerminalHandle: (terminalId: number, handle: TerminalHandle | null) => void;
  handleTerminalSearchResultsChange: (
    terminalId: number,
    payload: { activeMatchIndex: number; matchCount: number },
  ) => void;
  recordActiveTerminalCommand: (command: string) => void;
  handleActiveTerminalCdCommand: (targetPath: string | null) => void;
  handleActiveTerminalPwdCommand: (currentPath: string) => void;
  handleTerminalSessionMissing: (sessionId: string, message: string) => void;
  onReconnectActive: () => void;
  onDisconnectActive: () => void;
  activeConnection: {
    id: string;
    name: string;
    ip: string;
    terminalSessionId?: string;
    transferSessionId?: string;
    cwdPath?: string;
    cwdSyncVersion?: number;
  } | null;
  scriptSessionTargets: Array<{ sessionId: string; label: string }>;
  copyActiveTerminalSelection: () => void;
  pasteToActiveTerminal: () => void;
  applyHistoryCommand: (command: string, submit?: boolean) => void;
  onOpenCommandHistory: () => void;
  onOpenPortForwardDialog: () => void;
};

export function WorkspaceRightPanelContent({
  active,
  t,
  showHomeCard,
  innerContainerRef,
  innerLeftWidth,
  startInnerResize,
  isInnerResizing,
  connectionSearch,
  setConnectionSearch,
  recentSearch,
  setRecentSearch,
  normalizedConnectionSearch,
  filteredConnections,
  renderTreeNode,
  filteredRecentConnections,
  onDetachConnection,
  onConnectRecent,
  onDeleteRecent,
  onClearRecent,
  fileSplitContainerRef,
  filePanelHeight,
  filePanelCollapsed,
  isFileResizing,
  startFileResize,
  toggleFilePanelCollapsed,
  activeTerminal,
  activeTabIsLauncher,
  activeSearchState,
  updateActiveSearch,
  getTerminalHandle,
  setTerminalHandle,
  handleTerminalSearchResultsChange,
  recordActiveTerminalCommand,
  handleActiveTerminalCdCommand,
  handleActiveTerminalPwdCommand,
  handleTerminalSessionMissing,
  onReconnectActive,
  onDisconnectActive,
  activeConnection,
  scriptSessionTargets,
  copyActiveTerminalSelection,
  pasteToActiveTerminal,
  applyHistoryCommand,
  onOpenCommandHistory,
  onOpenPortForwardDialog,
}: WorkspaceRightPanelContentProps) {
  const activeTerminalSearchState = activeTerminal?.search ?? {
    query: "",
    activeMatchIndex: 0,
    matchCount: 0,
    isOpen: false,
  };
  const activeTerminalSessionId = getWorkspaceTerminalSessionId(activeTerminal);
  const terminalIsClosing = activeTerminal?.status === "closing";
  const terminalLayoutVersion = `${filePanelCollapsed ? "collapsed" : "expanded"}:${filePanelHeight ?? "auto"}`;
  const activeTerminalTranscriptContent = activeTerminal
    ? buildTerminalFallbackContent(activeTerminal, t)
    : "";
  const showTerminalCommandStrip =
    active &&
    activeTerminal?.transferState !== "transferring" &&
    !activeTabIsLauncher &&
    isTerminalProtocol(activeTerminal?.protocol);
  const activeTerminalInitialStatus:
    | "connecting"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error" = (() => {
    switch (activeTerminal?.status) {
      case "connected":
      case "connecting":
      case "reconnecting":
      case "degraded":
      case "disconnected":
      case "error":
        return activeTerminal.status;
      case "close_failed":
        return "error";
      default:
        return "connecting";
    }
  })();

  return (
    <div
      className={cn(
        "ws-main-surface min-h-0 flex-1 overflow-hidden rounded-none bg-transparent text-sm",
      )}
    >
      {showHomeCard ? (
        <WorkspaceHomeCard
          t={t}
          innerContainerRef={innerContainerRef}
          innerLeftWidth={innerLeftWidth}
          startInnerResize={startInnerResize}
          isInnerResizing={isInnerResizing}
          connectionSearch={connectionSearch}
          setConnectionSearch={setConnectionSearch}
          recentSearch={recentSearch}
          setRecentSearch={setRecentSearch}
          normalizedConnectionSearch={normalizedConnectionSearch}
          filteredConnections={filteredConnections}
          renderTreeNode={renderTreeNode}
          filteredRecentConnections={filteredRecentConnections}
          onDetachConnection={onDetachConnection}
          onConnectRecent={onConnectRecent}
          onDeleteRecent={onDeleteRecent}
          onClearRecent={onClearRecent}
        />
      ) : (
        <div className="h-full min-h-0 transition-[opacity,transform] duration-150">
            <div ref={fileSplitContainerRef} className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-hidden">
                <div className="relative h-full">
                  {active &&
                  activeSearchState.isOpen &&
                  !terminalIsClosing &&
                  activeTerminal?.transferState !== "transferring" &&
                  isTerminalProtocol(activeTerminal?.protocol) &&
                  activeTerminalSessionId ? (
                    <div className="ws-panel-surface-strong absolute right-4 top-4 z-20 flex items-center gap-2 rounded-none px-3 py-2">
                      <Search className="h-4 w-4 text-[var(--theme-accent-primary)]" />
                      <input
                        type="search"
                        value={activeSearchState.query}
                        onChange={(event) => {
                          const value = event.target.value;
                          updateActiveSearch((search) => ({
                            ...search,
                            query: value,
                            activeMatchIndex: value.trim() ? search.activeMatchIndex : 0,
                            matchCount: value.trim() ? search.matchCount : 0,
                          }));
                        }}
                        placeholder={t("workspaceRightPanel.searchTerminalOutput")}
                        className="w-64 bg-transparent text-sm text-[var(--theme-text-primary)] outline-none placeholder:text-[var(--theme-text-tertiary)]"
                      />
                      <span className="min-w-16 text-right text-xs text-[var(--theme-text-secondary)]">
                        {activeSearchState.matchCount > 0
                          ? `${activeSearchState.activeMatchIndex}/${activeSearchState.matchCount}`
                          : "0/0"}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 text-[var(--theme-text-secondary)]"
                        onClick={() => getTerminalHandle(activeTerminal?.id)?.findPrevious()}
                        aria-label={t("workspaceRightPanel.previousMatch")}
                      >
                        <ChevronUp className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 text-[var(--theme-text-secondary)]"
                        onClick={() => getTerminalHandle(activeTerminal?.id)?.findNext()}
                        aria-label={t("workspaceRightPanel.nextMatch")}
                      >
                        <ChevronDown className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="h-8 w-8 text-[var(--theme-text-secondary)]"
                        onClick={() => {
                          getTerminalHandle(activeTerminal?.id)?.clearSearch();
                          updateActiveSearch(() => ({
                            query: "",
                            activeMatchIndex: 0,
                            matchCount: 0,
                            isOpen: false,
                          }));
                        }}
                        aria-label={t("workspaceRightPanel.closeSearch")}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : null}

                  {active &&
                  activeTerminal &&
                  activeTerminal.transferState !== "transferring" &&
                  isTerminalProtocol(activeTerminal.protocol) &&
                  !activeTabIsLauncher ? (
                    <div className="absolute inset-0 z-10">
                      <TerminalViewLazy
                        key={activeTerminal.id}
                        onHandleChange={(handle) => {
                          setTerminalHandle(activeTerminal.id, handle);
                        }}
                        sessionId={activeTerminalSessionId ?? undefined}
                        transcriptContent={activeTerminalTranscriptContent}
                        visible={active}
                        evictionPolicy="disposeWhenHidden"
                        initialStatus={activeTerminalInitialStatus}
                        layoutVersion={terminalLayoutVersion}
                        searchOpen={activeTerminalSessionId ? activeTerminalSearchState.isOpen : false}
                        searchQuery={activeTerminalSessionId ? activeTerminalSearchState.query : ""}
                        onSearchResultsChange={(payload) =>
                          handleTerminalSearchResultsChange(activeTerminal.id, payload)
                        }
                        onCommandSubmit={recordActiveTerminalCommand}
                        initialWorkingDirectory={activeTerminal.cwdPath}
                        homeDirectory={activeTerminal.homePath}
                        onCdCommand={handleActiveTerminalCdCommand}
                        onPwdCommand={handleActiveTerminalPwdCommand}
                        onSessionMissing={handleTerminalSessionMissing}
                      />
                    </div>
                  ) : null}

                  {activeTerminal?.transferState === "transferring" ? (
                    <div className="flex h-full items-center justify-center px-4 py-3">
                      <div className="ws-card-surface flex max-w-md flex-col gap-3 rounded-none px-6 py-6 text-center">
                        <div className="text-sm font-medium text-[var(--theme-text-primary)]">
                          {t("workspaceRightPanel.transferringTitle")}
                        </div>
                        <div className="text-xs text-[var(--theme-text-secondary)]">
                          {t("workspaceRightPanel.transferringDesc")}
                        </div>
                      </div>
                    </div>
                  ) : null}

                </div>
              </div>

              <div
                role="separator"
                aria-orientation="horizontal"
                onMouseDown={filePanelCollapsed ? undefined : startFileResize}
                className={cn(
                  "relative z-10 h-px shrink-0 bg-[color:color-mix(in_srgb,var(--theme-border-primary)_78%,transparent)]",
                  filePanelCollapsed ? "cursor-default" : "cursor-row-resize",
                  isFileResizing
                    ? "bg-[var(--theme-accent-primary)]"
                    : "hover:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_40%,var(--theme-border-primary)_60%)]",
                )}
              >
              </div>

              <div
                className="app-surface-dense min-h-0 shrink-0 rounded-none border-x-0 border-y-0 shadow-none"
                style={{
                  height: filePanelCollapsed
                    ? `${FILE_PANEL_HEIGHT_COLLAPSED}px`
                    : filePanelHeight === null
                      ? "32%"
                      : `${filePanelHeight}px`,
                }}
              >
                <WorkspaceFilePanel
                  collapsed={filePanelCollapsed}
                  onToggleCollapsed={toggleFilePanelCollapsed}
                  connection={activeConnection}
                  sessionTargets={scriptSessionTargets}
                  onReconnect={onReconnectActive}
                  terminalCommandStripProps={
                    showTerminalCommandStrip
                      ? {
                          t,
                          sessionId: activeTerminalSessionId ?? undefined,
                          connectionStatus: activeTerminal?.status,
                          onReconnect: onReconnectActive,
                          onDisconnect: onDisconnectActive,
                          onCopyTerminalSelection: copyActiveTerminalSelection,
                          onPasteToTerminal: pasteToActiveTerminal,
                          onApplyHistoryCommand: applyHistoryCommand,
                          onOpenCommandHistory: onOpenCommandHistory,
                          onOpenPortForwardDialog: onOpenPortForwardDialog,
                          filePanelCollapsed,
                          onToggleFilePanelCollapsed: toggleFilePanelCollapsed,
                        }
                      : null
                  }
                />
              </div>
            </div>
        </div>
      )}
    </div>
  );
}
