"use client";

import {
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { TerminalHandle } from "@components/terminal/terminal-view";
import {
  hasWorkspaceProtocolCapability,
  isTerminalProtocol,
} from "@models/workspace/workspace-protocols";
import {
  getWorkspaceRuntimeSessionId,
  getWorkspaceTerminalSessionId,
} from "@models/workspace/workspace-session";
import { useTransition } from "@hooks/app/use-animation-config";
import { useWorkspaceTabDetach } from "@hooks/workspace/use-workspace-tab-detach";
import { WorkspaceRightPanelContent } from "./workspace-right-panel-content";
import { WorkspaceRightPanelTabbar } from "./workspace-right-panel-tabbar";
import { useWorkspaceRightPanelSession } from "@hooks/workspace/use-workspace-right-panel-session";
import {
  FILE_PANEL_HEIGHT_DEFAULT,
  FILE_PANEL_HEIGHT_MIN,
  SHELL_PANEL_MIN,
  type WorkspaceRightPanelProps,
} from "@models/workspace/workspace-right-panel-types";

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function WorkspaceRightPanel({
  active,
  t,
  isEnglish,
  terminals,
  setTerminals,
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
}: WorkspaceRightPanelProps) {
  const transition = useTransition();
  const [filePanelHeight, setFilePanelHeight] = useState<number | null>(null);
  const [filePanelCollapsed, setFilePanelCollapsed] = useState(false);
  const [isFileResizing, setIsFileResizing] = useState(false);
  const [transferPanelOpen, setTransferPanelOpen] = useState(false);
  const [transferPanelAnchor, setTransferPanelAnchor] = useState<{
    left: number;
    top: number;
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
  const transferButtonRef = useRef<HTMLButtonElement | null>(null);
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
  const { startTabDetachDrag } = useWorkspaceTabDetach({
    terminals,
    activeTerminalId,
    onDetachConnection,
    setTerminals,
    setActiveTerminalId,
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
    copyActiveTerminalSelection,
    pasteToActiveTerminal,
    applyHistoryCommand,
  } = useWorkspaceRightPanelSession({
    active,
    terminals,
    activeTerminalId,
    setTerminals,
    isEnglish,
    getTerminalHandle,
  });
  const handleCreateTerminal = useCallback(() => {
    if (activeTerminal && activeTerminal.kind !== "launcher") {
      void duplicateTerminal(activeTerminal.id);
      return;
    }
    openHomeCard();
  }, [activeTerminal, duplicateTerminal, openHomeCard]);
  const updateTransferPanelAnchor = useCallback(() => {
    const rect = transferButtonRef.current?.getBoundingClientRect();
    if (!rect) {
      setTransferPanelAnchor(null);
      return;
    }
    const panelWidth = 384;
    const gap = 8;
    const margin = 12;
    const left = Math.max(
      margin,
      Math.min(
        rect.right - panelWidth,
        window.innerWidth - panelWidth - margin,
      ),
    );
    const top = Math.max(
      margin,
      Math.min(rect.bottom + gap, window.innerHeight - margin),
    );
    setTransferPanelAnchor({ left, top });
  }, []);
  useEffect(() => {
    if (!transferPanelOpen) return;
    const raf = window.requestAnimationFrame(() => {
      updateTransferPanelAnchor();
    });
    const handleReposition = () => updateTransferPanelAnchor();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [transferPanelOpen, updateTransferPanelAnchor]);
  const effectiveTransferPanelOpen =
    transferPanelOpen &&
    hasWorkspaceProtocolCapability(activeTerminal?.protocol, "fileTransfer") &&
    Boolean(getWorkspaceTerminalSessionId(activeTerminal));
  const showHomeCard = terminals.length === 0 || activeTabIsLauncher;

  useEffect(() => {
    if (!activeTerminal || activeTerminal.kind === "launcher") {
      return;
    }

    const runtimeSessionId = getWorkspaceRuntimeSessionId(activeTerminal);
    if (!runtimeSessionId) {
      return;
    }

    const timer = window.setTimeout(() => {
      getTerminalHandle(activeTerminal.id)?.focusTerminal();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [activeTerminal, getTerminalHandle]);
  const contextTarget = tabContextMenu
    ? (terminals.find(
        (terminal) => terminal.id === tabContextMenu.terminalId,
      ) ?? null)
    : null;

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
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
        searchAvailable={
          isTerminalProtocol(activeTerminal?.protocol) &&
          Boolean(getWorkspaceTerminalSessionId(activeTerminal))
        }
        transferAvailable={
          hasWorkspaceProtocolCapability(activeTerminal?.protocol, "fileTransfer") &&
          Boolean(getWorkspaceTerminalSessionId(activeTerminal))
        }
        hasActiveTransfers={hasActiveTransfers}
        transferButtonRef={transferButtonRef}
        setTransferPanelOpen={setTransferPanelOpen}
        updateTransferPanelAnchor={updateTransferPanelAnchor}
        tabContextMenu={tabContextMenu}
        setTabContextMenu={setTabContextMenu}
        contextTarget={contextTarget}
        duplicateTerminal={duplicateTerminal}
        closeAllTerminals={closeAllTerminals}
        closeLeftTerminals={closeLeftTerminals}
        closeRightTerminals={closeRightTerminals}
        startTabDetachDrag={startTabDetachDrag}
        suppressTabClickRef={suppressTabClickRef}
      />

      <WorkspaceRightPanelContent
        active={active}
        t={t}
        isEnglish={isEnglish}
        transition={transition}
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
        openHomeCard={openHomeCard}
        handleCreateTerminal={handleCreateTerminal}
        handleTerminalSessionMissing={handleTerminalSessionMissing}
        onReconnectActive={onReconnectActive}
        onDisconnectActive={onDisconnectActive}
        activeConnection={activeConnection}
        scriptSessionTargets={scriptSessionTargets}
        activeCommandHistory={activeCommandHistory}
        effectiveTransferPanelOpen={effectiveTransferPanelOpen}
        setTransferPanelOpen={setTransferPanelOpen}
        transferPanelAnchor={transferPanelAnchor}
        copyActiveTerminalSelection={copyActiveTerminalSelection}
        pasteToActiveTerminal={pasteToActiveTerminal}
        applyHistoryCommand={applyHistoryCommand}
      />
    </div>
  );
}
