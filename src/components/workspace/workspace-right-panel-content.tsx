"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent as ReactMouseEvent, MutableRefObject, ReactNode } from "react";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { Button } from "@components/ui/button";
import { TerminalView, type TerminalHandle } from "@components/terminal/terminal-view";
import { cn } from "@utils/cn";
import {
  isDesktopProtocol,
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import {
  getWorkspaceRuntimeSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { WorkspaceDesktopView } from "./workspace-desktop-view";
import { WorkspaceFilePanel } from "./workspace-file-panel";
import { WorkspaceHomeCard } from "./workspace-home-card";
import type {
  ConnectionTreeNode,
  RecentConnection,
  TerminalTab,
  TranslateFn,
} from "@models/workspace/workspace-right-panel-types";
import { FILE_PANEL_HEIGHT_COLLAPSED } from "@models/workspace/workspace-right-panel-types";

type WorkspaceRightPanelContentProps = {
  active: boolean;
  t: TranslateFn;
  isEnglish: boolean;
  transition: Transition;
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
  handleActiveTerminalPwdCommand: () => void;
  handleTerminalSessionMissing: (sessionId: string, message: string) => void;
  onReconnectActive: () => void;
  onDisconnectActive: () => void;
  activeConnection: {
    id: string;
    name: string;
    ip: string;
    sessionId?: string;
    cwdPath?: string;
  } | null;
  scriptSessionTargets: Array<{ sessionId: string; label: string }>;
  activeCommandHistory: Array<{ id: string; command: string; recordedAt: number }>;
  copyActiveTerminalSelection: () => void;
  pasteToActiveTerminal: () => void;
  applyHistoryCommand: (command: string, submit?: boolean) => void;
};

export function WorkspaceRightPanelContent({
  active,
  t,
  isEnglish,
  transition,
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
  activeCommandHistory,
  copyActiveTerminalSelection,
  pasteToActiveTerminal,
  applyHistoryCommand,
}: WorkspaceRightPanelContentProps) {
  const router = useRouter();
  const activeTerminalSearchState = activeTerminal?.search ?? {
    query: "",
    activeMatchIndex: 0,
    matchCount: 0,
    isOpen: false,
  };
  const activeTerminalSessionId = getWorkspaceTerminalSessionId(activeTerminal);
  const activeRuntimeSessionId = getWorkspaceRuntimeSessionId(activeTerminal);

  return (
    <div
      className={cn(
        "ws-main-surface min-h-0 flex-1 overflow-hidden rounded-none bg-transparent text-sm",
      )}
    >
      <AnimatePresence initial={false} mode="wait">
        {showHomeCard ? (
          <WorkspaceHomeCard
            t={t}
            isEnglish={isEnglish}
            transition={transition}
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
          <motion.div
            key="workspace-terminal"
            initial={{ opacity: 0, y: 8, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.995 }}
            transition={transition}
            className="h-full min-h-0"
          >
            <div ref={fileSplitContainerRef} className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-hidden">
                <div className="relative h-full">
                  {active &&
                  activeSearchState.isOpen &&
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
                  activeTerminalSessionId ? (
                    <div className="absolute inset-0 z-10">
                      <TerminalView
                        ref={(handle) => {
                          setTerminalHandle(activeTerminal.id, handle);
                        }}
                        sessionId={activeTerminalSessionId}
                        initialStatus={
                          activeTerminal.status === "idle"
                            ? "connecting"
                            : activeTerminal.status === "reconnecting"
                              ? "reconnecting"
                              : activeTerminal.status === "degraded"
                                ? "degraded"
                                : activeTerminal.status === "error"
                                  ? "error"
                                  : activeTerminal.status === "connected"
                                    ? "connected"
                            : "connecting"
                        }
                        layoutVersion={`${filePanelCollapsed ? "collapsed" : "expanded"}:${filePanelHeight ?? "auto"}`}
                        searchOpen={activeTerminalSearchState.isOpen}
                        searchQuery={activeTerminalSearchState.query}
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

                  {active &&
                  activeTerminal &&
                  isDesktopProtocol(activeTerminal.protocol) &&
                  activeRuntimeSessionId ? (
                    <div className="absolute inset-0 z-10">
                      <WorkspaceDesktopView
                        sessionId={activeRuntimeSessionId}
                        protocol={activeTerminal.protocol}
                        isEnglish={isEnglish}
                        onReconnect={onReconnectActive}
                        onDisconnect={onDisconnectActive}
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

                  {activeTerminal &&
                  activeTerminal.transferState !== "transferring" &&
                  !activeTabIsLauncher &&
                  !(
                    (isTerminalProtocol(activeTerminal.protocol) &&
                      getWorkspaceTerminalSessionId(activeTerminal)) ||
                    (isDesktopProtocol(activeTerminal.protocol) &&
                      getWorkspaceRuntimeSessionId(activeTerminal))
                  ) ? (
                    <div className="flex h-full items-center justify-center px-4 py-3">
                      <div className="ws-card-surface flex max-w-md flex-col gap-3 rounded-none px-6 py-6 text-center">
                        <div className="text-sm font-medium text-[var(--theme-text-primary)]">
                          {activeTerminal.status === "connecting"
                            ? t("workspaceRightPanel.shellPreparing")
                            : t("workspaceRightPanel.shellUnavailable")}
                        </div>
                        <div className="text-xs text-[var(--theme-text-secondary)]">
                          {activeTerminal.errorMessage ??
                            t("workspaceRightPanel.shellNotReady")}
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 rounded-full px-3"
                            onClick={onReconnectActive}
                          >
                            {t("workspaceRightPanel.retryConnection")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-8 rounded-full px-3"
                            onClick={() => router.push("/connections")}
                          >
                            {t("workspaceRightPanel.openConnections")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 rounded-full px-3"
                            onClick={() =>
                              router.push(
                                `/connections?intent=edit-config&nodeId=${encodeURIComponent(activeTerminal.nodeId)}`,
                              )
                            }
                          >
                            {t("workspaceRightPanel.editConnection")}
                          </Button>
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
                  "group relative z-10 h-1 shrink-0 bg-[var(--theme-border)]",
                  filePanelCollapsed ? "cursor-default" : "cursor-row-resize",
                  isFileResizing
                    ? "bg-[var(--theme-accent-primary)]"
                    : "hover:bg-[var(--theme-accent-primary)]/50",
                )}
              >
                <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-current opacity-20" />
              </div>

              <div
                className="app-surface-dense min-h-0 shrink-0 rounded-none border-x-0 border-b-0"
                style={{
                  height: filePanelCollapsed
                    ? `${FILE_PANEL_HEIGHT_COLLAPSED}px`
                    : filePanelHeight === null
                      ? "32%"
                      : `${filePanelHeight}px`,
                }}
              >
                <WorkspaceFilePanel
                  isEnglish={isEnglish}
                  collapsed={filePanelCollapsed}
                  onToggleCollapsed={toggleFilePanelCollapsed}
                  connection={activeConnection}
                  sessionTargets={scriptSessionTargets}
                  commandHistory={activeCommandHistory}
                  onReconnect={onReconnectActive}
                  onDisconnect={onDisconnectActive}
                  onCopyTerminalSelection={copyActiveTerminalSelection}
                  onPasteToTerminal={pasteToActiveTerminal}
                  onApplyHistoryCommand={applyHistoryCommand}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
