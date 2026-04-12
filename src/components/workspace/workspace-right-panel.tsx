"use client";

import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import type { TerminalHandle } from "@components/terminal/terminal-view";
import {
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import {
  getWorkspaceTerminalSessionId,
  getWorkspaceTransferSessionId,
} from "@models/workspace/workspace-session";
import { useConfigStore } from "@stores/config/use-config-store";
import { useWorkspaceTabWindowTransfer } from "@hooks/workspace/use-workspace-tab-window-transfer";
import { WorkspaceRightPanelContent } from "./workspace-right-panel-content";
import { WorkspaceRightPanelTabbar } from "./workspace-right-panel-tabbar";
import { useWorkspaceRightPanelSession } from "@hooks/workspace/use-workspace-right-panel-session";
import { useSftpTransferEventBridge } from "@hooks/runtime/use-sftp-transfer-event-bridge";
import {
  FILE_PANEL_HEIGHT_DEFAULT,
  FILE_PANEL_HEIGHT_MIN,
  SHELL_PANEL_MIN,
  type WorkspaceRightPanelProps,
} from "@models/workspace/workspace-right-panel-types";
import { clamp } from "@models/workspace/workspace-page-model";

type WorkspaceOverlay =
  | "none"
  | "session-tools"
  | "speed-test"
  | "command-history"
  | "port-forward";

const WorkspaceSessionToolsPanel = dynamic(
  () => import("./workspace-session-tools-panel").then((mod) => mod.WorkspaceSessionToolsPanel),
  { ssr: false, loading: () => null },
);

const WorkspaceSpeedTestDialog = dynamic(
  () => import("./workspace-speed-test-dialog").then((mod) => mod.WorkspaceSpeedTestDialog),
  { ssr: false, loading: () => null },
);

const WorkspaceCommandHistoryDialog = dynamic(
  () => import("./workspace-command-history-dialog").then((mod) => mod.WorkspaceCommandHistoryDialog),
  { ssr: false, loading: () => null },
);

const WorkspacePortForwardDialog = dynamic(
  () => import("./workspace-port-forward-dialog").then((mod) => mod.WorkspacePortForwardDialog),
  { ssr: false, loading: () => null },
);

function getSessionToolsPanelWidth(containerWidth: number) {
  const margin = 12;
  const availableWidth = Math.max(0, containerWidth - margin * 2);
  const desiredWidth = Math.max(320, Math.floor(availableWidth / 3));
  return Math.min(540, desiredWidth, availableWidth);
}

export function WorkspaceRightPanel({
  active,
  t,
  isEnglish,
  terminals,
  activeTerminalId,
  setActiveTerminalId,
  openHomeCard,
  closeTerminal,
  duplicateTerminal,
  closeAllTerminals,
  closeLeftTerminals,
  closeRightTerminals,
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
  onReconnectActive,
  onDisconnectActive,
  onOpenSystemInfo,
  onOpenProcessManager,
  connectionOs,
}: WorkspaceRightPanelProps) {
  useSftpTransferEventBridge();

  const defaultDownloadPath = useConfigStore(
    (state) => state.config.defaultDownloadPath,
  );
  const [filePanelHeight, setFilePanelHeight] = useState<number | null>(null);
  const [filePanelCollapsed, setFilePanelCollapsed] = useState(false);
  const [isFileResizing, setIsFileResizing] = useState(false);
  const [overlay, setOverlay] = useState<WorkspaceOverlay>("none");
  const [sessionToolsAnchor, setSessionToolsAnchor] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const [tabContextMenu, setTabContextMenu] = useState<{
    x: number;
    y: number;
    terminalId: number;
  } | null>(null);
  const fileSplitContainerRef = useRef<HTMLDivElement | null>(null);
  const lastExpandedFilePanelHeightRef = useRef(FILE_PANEL_HEIGHT_DEFAULT);
  const fileResizeStateRef = useRef<{
    startY: number;
    startHeight: number;
  } | null>(null);
  const rightPanelRef = useRef<HTMLDivElement | null>(null);
  const sessionToolsLayerRef = useRef<HTMLDivElement | null>(null);
  const sessionToolsButtonRef = useRef<HTMLButtonElement | null>(null);
  const terminalHandlesRef = useRef<Map<number, TerminalHandle | null>>(new Map());
  const suppressTabClickRef = useRef<number | null>(null);
  const startFileResize = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (filePanelCollapsed) {
        return;
      }
      event.preventDefault();
      fileResizeStateRef.current = {
        startY: event.clientY,
        startHeight: filePanelHeight ?? FILE_PANEL_HEIGHT_DEFAULT,
      };
      setIsFileResizing(true);
    },
    [filePanelCollapsed, filePanelHeight],
  );

  useEffect(() => {
    if (filePanelCollapsed || filePanelHeight === null) {
      return;
    }
    lastExpandedFilePanelHeightRef.current = filePanelHeight;
  }, [filePanelCollapsed, filePanelHeight]);

  useEffect(() => {
    if (!isFileResizing) return;

    const onMouseMove = (event: MouseEvent) => {
      const state = fileResizeStateRef.current;
      const totalHeight = fileSplitContainerRef.current?.clientHeight ?? 0;
      if (!state || totalHeight <= 0) return;

      const maxHeight = Math.max(
        FILE_PANEL_HEIGHT_MIN,
        totalHeight - SHELL_PANEL_MIN,
      );
      const deltaY = event.clientY - state.startY;
      const nextHeight = clamp(
        state.startHeight - deltaY,
        FILE_PANEL_HEIGHT_MIN,
        maxHeight,
      );
      setFilePanelHeight(nextHeight);
    };

    const onMouseUp = () => {
      fileResizeStateRef.current = null;
      setIsFileResizing(false);
    };

    document.body.style.userSelect = "none";
    document.body.style.cursor = "row-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isFileResizing]);

  useEffect(() => {
    const container = fileSplitContainerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      const totalHeight = container.clientHeight;
      if (totalHeight <= 0) return;
      const maxHeight = Math.max(
        FILE_PANEL_HEIGHT_MIN,
        totalHeight - SHELL_PANEL_MIN,
      );
      setFilePanelHeight((prev) => {
        if (prev === null) {
          return clamp(
            Math.round(totalHeight * 0.32),
            FILE_PANEL_HEIGHT_MIN,
            maxHeight,
          );
        }
        return clamp(prev, FILE_PANEL_HEIGHT_MIN, maxHeight);
      });
    });

    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const toggleFilePanelCollapsed = useCallback(() => {
    if (filePanelCollapsed) {
      const totalHeight = fileSplitContainerRef.current?.clientHeight ?? 0;
      const maxHeight =
        totalHeight > 0
          ? Math.max(FILE_PANEL_HEIGHT_MIN, totalHeight - SHELL_PANEL_MIN)
          : lastExpandedFilePanelHeightRef.current;
      setFilePanelHeight(
        clamp(
          lastExpandedFilePanelHeightRef.current,
          FILE_PANEL_HEIGHT_MIN,
          Math.max(FILE_PANEL_HEIGHT_MIN, maxHeight),
        ),
      );
      setFilePanelCollapsed(false);
      return;
    }

    if (filePanelHeight !== null) {
      lastExpandedFilePanelHeightRef.current = filePanelHeight;
    }
    setFilePanelCollapsed(true);
  }, [filePanelCollapsed, filePanelHeight]);

  useEffect(() => {
    if (!tabContextMenu) return;

    const closeMenu = () => setTabContextMenu(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTabContextMenu(null);
      }
    };

    window.addEventListener("mousedown", closeMenu);
    window.addEventListener("blur", closeMenu);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("blur", closeMenu);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [tabContextMenu]);
  const getTerminalHandle = useCallback(
    (terminalId: number | null | undefined) => {
      if (terminalId === null || terminalId === undefined) {
        return null;
      }
      return terminalHandlesRef.current.get(terminalId) ?? null;
    },
    [],
  );
  const setTerminalHandle = useCallback(
    (terminalId: number, handle: TerminalHandle | null) => {
      terminalHandlesRef.current.set(terminalId, handle);
    },
    [],
  );
  const { handleTabDragStart, handleTabDragEnd } = useWorkspaceTabWindowTransfer({
    activeTerminalId,
    t,
    suppressTabClickRef,
  });
  const {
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
  } = useWorkspaceRightPanelSession({
    terminals,
    activeTerminalId,
    t,
    getTerminalHandle,
  });
  const updateSessionToolsAnchor = useCallback(() => {
    const buttonRect = sessionToolsButtonRef.current?.getBoundingClientRect();
    const panelRect = rightPanelRef.current?.getBoundingClientRect();
    if (!buttonRect || !panelRect) {
      setSessionToolsAnchor(null);
      return;
    }
    const panelWidth = getSessionToolsPanelWidth(panelRect.width);
    const panelHeight =
      sessionToolsLayerRef.current?.getBoundingClientRect().height ?? 420;
    const gap = 8;
    const margin = 12;
    const maxLeft = Math.max(margin, panelRect.width - panelWidth - margin);
    const buttonRight = buttonRect.right - panelRect.left;
    const buttonBottom = buttonRect.bottom - panelRect.top;
    const buttonTop = buttonRect.top - panelRect.top;
    const left = clamp(buttonRight - panelWidth, margin, maxLeft);
    const belowTop = buttonBottom + gap;
    const aboveTop = buttonTop - panelHeight - gap;
    const maxTop = Math.max(margin, panelRect.height - panelHeight - margin);
    const top =
      belowTop + panelHeight <= panelRect.height - margin
        ? clamp(belowTop, margin, maxTop)
        : aboveTop >= margin
          ? clamp(aboveTop, margin, maxTop)
          : clamp(maxTop, margin, maxTop);
    setSessionToolsAnchor({ left, top, width: panelWidth });
  }, []);
  useEffect(() => {
    if (overlay !== "session-tools") return;
    const raf = window.requestAnimationFrame(() => {
      updateSessionToolsAnchor();
    });
    const handleReposition = () => updateSessionToolsAnchor();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [overlay, updateSessionToolsAnchor]);
  useEffect(() => {
    if (overlay !== "session-tools") return;
    const target = sessionToolsButtonRef.current;
    const panel = rightPanelRef.current;
    if (!target || !panel || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      updateSessionToolsAnchor();
    });
    observer.observe(target);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [overlay, updateSessionToolsAnchor]);
  useEffect(() => {
    if (overlay !== "session-tools") return;
    const layer = sessionToolsLayerRef.current;
    if (!layer || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      updateSessionToolsAnchor();
    });
    observer.observe(layer);
    return () => observer.disconnect();
  }, [overlay, updateSessionToolsAnchor]);
  useEffect(() => {
    if (overlay !== "session-tools") return;
    updateSessionToolsAnchor();
  }, [overlay, activeTerminalId, terminals.length, updateSessionToolsAnchor]);
  useEffect(() => {
    if (overlay !== "session-tools") return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (sessionToolsLayerRef.current?.contains(target)) {
        return;
      }
      if (sessionToolsButtonRef.current?.contains(target)) {
        return;
      }
      setOverlay("none");
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOverlay("none");
      }
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [overlay]);
  const sessionToolsTerminalSessionId =
    activeTerminal?.transferState !== "transferring" &&
    isTerminalProtocol(activeTerminal?.protocol)
      ? (getWorkspaceTerminalSessionId(activeTerminal) ?? undefined)
      : undefined;
  const sessionToolsTransferSessionId =
    activeTerminal?.transferState !== "transferring" &&
    isTerminalProtocol(activeTerminal?.protocol)
      ? (getWorkspaceTransferSessionId(activeTerminal) ?? undefined)
      : undefined;
  const sessionToolsAvailable = Boolean(sessionToolsTerminalSessionId);
  const commandHistoryAvailable = Boolean(sessionToolsTerminalSessionId);
  const effectiveOverlay =
    overlay === "session-tools" && !sessionToolsAvailable
      ? "none"
      : overlay === "command-history" && !commandHistoryAvailable
        ? "none"
        : overlay;
  const effectiveSessionToolsOpen = effectiveOverlay === "session-tools";
  const showHomeCard = terminals.length === 0 || activeTabIsLauncher;
  const previousOverlayRef = useRef<WorkspaceOverlay>("none");

  useEffect(() => {
    if (!activeTerminal || activeTerminal.kind === "launcher") {
      return;
    }

    const terminalSessionId = getWorkspaceTerminalSessionId(activeTerminal);
    if (!terminalSessionId) {
      return;
    }

    const timer = window.setTimeout(() => {
      getTerminalHandle(activeTerminal.id)?.focusTerminal();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeTerminal, getTerminalHandle]);

  useEffect(() => {
    const previousOverlay = previousOverlayRef.current;
    previousOverlayRef.current = effectiveOverlay;

    if (
      (previousOverlay === "command-history" || previousOverlay === "port-forward") &&
      effectiveOverlay !== previousOverlay &&
      activeTerminal?.id !== undefined
    ) {
      const timer = window.setTimeout(() => {
        getTerminalHandle(activeTerminal.id)?.focusTerminal();
      }, 40);
      return () => window.clearTimeout(timer);
    }

    return undefined;
  }, [activeTerminal?.id, effectiveOverlay, getTerminalHandle]);
  const contextTarget = tabContextMenu
    ? (terminals.find(
        (terminal) => terminal.id === tabContextMenu.terminalId,
      ) ?? null)
    : null;

  return (
    <div ref={rightPanelRef} className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
      <WorkspaceRightPanelTabbar
        t={t}
        isEnglish={isEnglish}
        terminals={terminals}
        activeTerminalId={activeTerminalId}
        setActiveTerminalId={setActiveTerminalId}
        closeTerminal={closeTerminal}
        openHomeCard={openHomeCard}
        activeSearchState={activeSearchState}
        toggleTerminalSearch={toggleTerminalSearch}
        searchAvailable={activeTerminal?.transferState !== "transferring" && isTerminalProtocol(activeTerminal?.protocol) && Boolean(getWorkspaceTerminalSessionId(activeTerminal))}
        sessionToolsOpen={effectiveSessionToolsOpen}
        sessionToolsAvailable={sessionToolsAvailable}
        hasActiveTransfers={hasActiveTransfers}
        sessionToolsButtonRef={sessionToolsButtonRef}
        setSessionToolsOpen={(updater) => {
          const current = effectiveOverlay === "session-tools";
          const next =
            typeof updater === "function" ? updater(current) : updater;
          setOverlay(next ? "session-tools" : "none");
        }}
        updateSessionToolsAnchor={updateSessionToolsAnchor}
        tabContextMenu={tabContextMenu}
        setTabContextMenu={setTabContextMenu}
        contextTarget={contextTarget}
        duplicateTerminal={duplicateTerminal}
        closeAllTerminals={closeAllTerminals}
        closeLeftTerminals={closeLeftTerminals}
        closeRightTerminals={closeRightTerminals}
        handleTabDragStart={handleTabDragStart}
        handleTabDragEnd={handleTabDragEnd}
        suppressTabClickRef={suppressTabClickRef}
      />

      {effectiveSessionToolsOpen && sessionToolsAnchor ? (
        <div
          ref={sessionToolsLayerRef}
          className="absolute z-40 max-w-[calc(100%-0.75rem)]"
          style={{
            left: sessionToolsAnchor.left,
            top: sessionToolsAnchor.top,
            width: sessionToolsAnchor.width,
          }}
        >
          <div className="app-surface-floating overflow-hidden rounded-xl border border-[color:var(--theme-border-primary)] shadow-[0_18px_48px_color-mix(in_srgb,var(--theme-shadow)_22%,transparent)]">
            <WorkspaceSessionToolsPanel
              terminalSessionId={sessionToolsTerminalSessionId}
              transferSessionId={sessionToolsTransferSessionId}
              connectionName={activeTerminal?.nodeName}
              connectionIp={activeTerminal?.nodeIp}
              connectionOs={connectionOs}
              defaultDownloadPath={defaultDownloadPath}
              onOpenSystemInfo={onOpenSystemInfo}
              onOpenProcessManager={onOpenProcessManager}
              onOpenSpeedTestDialog={() => setOverlay("speed-test")}
              onOpenPortForwardDialog={() => setOverlay("port-forward")}
              onRunTerminalCommand={applyHistoryCommand}
            />
          </div>
        </div>
      ) : null}

      {effectiveOverlay === "speed-test" ? (
        <WorkspaceSpeedTestDialog
          open
          onOpenChange={(open) => setOverlay(open ? "speed-test" : "none")}
          sessionId={sessionToolsTerminalSessionId}
          connectionName={activeTerminal?.nodeName}
          connectionIp={activeTerminal?.nodeIp}
          connectionOs={connectionOs}
        />
      ) : null}
      {effectiveOverlay === "command-history" ? (
        <WorkspaceCommandHistoryDialog
          open
          onOpenChange={(open) => setOverlay(open ? "command-history" : "none")}
          t={t}
          commandHistory={activeCommandHistory}
          onApplyHistoryCommand={applyHistoryCommand}
          onDeleteHistoryEntry={deleteHistoryEntry}
          onClearCommandHistory={clearCommandHistory}
          onCopyHistoryCommand={copyHistoryCommand}
          connectionName={activeTerminal?.nodeName}
          connectionIp={activeTerminal?.nodeIp}
        />
      ) : null}
      {effectiveOverlay === "port-forward" ? (
        <WorkspacePortForwardDialog
          open
          onOpenChange={(open) => setOverlay(open ? "port-forward" : "none")}
          isEnglish={isEnglish}
          sessionId={sessionToolsTerminalSessionId}
          connectionName={activeTerminal?.nodeName}
          connectionIp={activeTerminal?.nodeIp}
        />
      ) : null}

      <WorkspaceRightPanelContent
        active={active}
        t={t}
        showHomeCard={showHomeCard}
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
        fileSplitContainerRef={fileSplitContainerRef}
        filePanelHeight={filePanelHeight}
        filePanelCollapsed={filePanelCollapsed}
        isFileResizing={isFileResizing}
        startFileResize={startFileResize}
        toggleFilePanelCollapsed={toggleFilePanelCollapsed}
        activeTerminal={activeTerminal}
        activeTabIsLauncher={activeTabIsLauncher}
        activeSearchState={activeSearchState}
        updateActiveSearch={updateActiveSearch}
        getTerminalHandle={getTerminalHandle}
        setTerminalHandle={setTerminalHandle}
        handleTerminalSearchResultsChange={handleTerminalSearchResultsChange}
        recordActiveTerminalCommand={recordActiveTerminalCommand}
        handleActiveTerminalCdCommand={handleActiveTerminalCdCommand}
        handleActiveTerminalPwdCommand={handleActiveTerminalPwdCommand}
        handleTerminalSessionMissing={handleTerminalSessionMissing}
        onReconnectActive={onReconnectActive}
        onDisconnectActive={onDisconnectActive}
        activeConnection={activeConnection}
        scriptSessionTargets={scriptSessionTargets}
        copyActiveTerminalSelection={copyActiveTerminalSelection}
        pasteToActiveTerminal={pasteToActiveTerminal}
        applyHistoryCommand={applyHistoryCommand}
        onOpenCommandHistory={() => setOverlay("command-history")}
        onOpenPortForwardDialog={() => setOverlay("port-forward")}
      />
    </div>
  );
}




