"use client";

import type { MutableRefObject } from "react";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  History,
  Plug,
  Unplug,
} from "lucide-react";
import { Button } from "@components/ui/button";
import type { SftpTransfer } from "@models/runtime/sftp";
import type { WorkspaceCommandHistoryEntry } from "@models/workspace/workspace-model";
import { TransferPanel } from "./workspace-transfer-panel";
import { WorkspacePortForwardPanel } from "./workspace-port-forward-panel";
import { WorkspaceFileSelectionActions } from "./workspace-file-selection-actions";
import type { buildWorkspaceFilePanelLabels } from "@models/workspace/workspace-file-panel-labels";

type WorkspaceFilePanelLabels = ReturnType<typeof buildWorkspaceFilePanelLabels>;

type WorkspaceFilePanelToolbarProps = {
  isEnglish: boolean;
  labels: WorkspaceFilePanelLabels;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  panelMode: "files" | "scripts";
  setPanelMode: (mode: "files" | "scripts") => void;
  onBatchDownload: () => void;
  onBatchDelete: () => void;
  selectedCount: number;
  sessionId?: string;
  connectionStatus?:
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error";
  onReconnect?: () => void;
  onDisconnect?: () => void;
  onCopyTerminalSelection?: () => void;
  onPasteToTerminal?: () => void;
  historyPanelOpen: boolean;
  setHistoryPanelOpen: (open: boolean | ((value: boolean) => boolean)) => void;
  commandHistory: WorkspaceCommandHistoryEntry[];
  onApplyHistoryCommand?: (command: string, submit?: boolean) => void;
  historyLayerRef: MutableRefObject<HTMLDivElement | null>;
  portForwardOpen: boolean;
  setPortForwardOpen: (open: boolean | ((value: boolean) => boolean)) => void;
  portForwardLayerRef: MutableRefObject<HTMLDivElement | null>;
  transferPanelOpen: boolean;
  transferPanelAnchor?: { left: number; top: number } | null;
  transferLayerRef: MutableRefObject<HTMLDivElement | null>;
  transfers: SftpTransfer[];
  clearCompletedTransfers: () => void;
  retryTransfer: (transfer: SftpTransfer) => Promise<void>;
  cancelTransfer: (id: string) => Promise<void>;
  dismissTransfer: (id: string) => void;
};

export function WorkspaceFilePanelToolbar({
  isEnglish,
  labels,
  collapsed,
  onToggleCollapsed,
  panelMode,
  setPanelMode,
  onBatchDownload,
  onBatchDelete,
  selectedCount,
  sessionId,
  connectionStatus,
  onReconnect,
  onDisconnect,
  onCopyTerminalSelection,
  onPasteToTerminal,
  historyPanelOpen,
  setHistoryPanelOpen,
  commandHistory,
  onApplyHistoryCommand,
  historyLayerRef,
  portForwardOpen,
  setPortForwardOpen,
  portForwardLayerRef,
  transferPanelOpen,
  transferPanelAnchor,
  transferLayerRef,
  transfers,
  clearCompletedTransfers,
  retryTransfer,
  cancelTransfer,
  dismissTransfer,
}: WorkspaceFilePanelToolbarProps) {
  const canUseTerminalActions = Boolean(sessionId);
  const connectedLike =
    connectionStatus === "connected" ||
    connectionStatus === "connecting" ||
    connectionStatus === "reconnecting" ||
    connectionStatus === "degraded";
  const connectionButtonTitle = connectedLike
    ? (isEnglish ? "Disconnect" : "断开")
    : (isEnglish ? "Reconnect" : "重连");
  const connectionAction = connectedLike ? onDisconnect : onReconnect;
  const connectionDisabled = connectedLike
    ? (!sessionId || !onDisconnect)
    : !onReconnect;

  return (
    <div className="app-surface-dense flex shrink-0 flex-col gap-1.5 rounded-none border-x-0 border-t-0 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div>
          <div className="app-surface-card inline-flex items-center rounded-lg p-0.5">
            <Button
              type="button"
              size="sm"
              variant={panelMode === "files" ? "secondary" : "ghost"}
              className="h-7 min-w-[72px] px-2 text-[11px]"
              onClick={() => setPanelMode("files")}
            >
              {labels.filesTab}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={panelMode === "scripts" ? "secondary" : "ghost"}
              className="h-7 min-w-[72px] px-2 text-[11px]"
              onClick={() => setPanelMode("scripts")}
            >
              {labels.scriptsTab}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            title={connectionButtonTitle}
            onClick={connectionAction}
            disabled={connectionDisabled}
            className="h-7 w-7 text-[11px]"
          >
            {connectedLike ? <Unplug className="h-3 w-3" /> : <Plug className="h-3 w-3" />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={labels.copyTerminalSelection}
            onClick={onCopyTerminalSelection}
            disabled={!canUseTerminalActions || !onCopyTerminalSelection}
            className="h-7 w-7 text-[11px]"
          >
            <ClipboardCopy className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={labels.pasteToTerminal}
            onClick={onPasteToTerminal}
            disabled={!canUseTerminalActions || !onPasteToTerminal}
            className="h-7 w-7 text-[11px]"
          >
            <ClipboardPaste className="h-3 w-3" />
          </Button>
          <div className="relative" ref={historyLayerRef}>
            <Button
              variant="ghost"
              size="icon-sm"
              title={labels.terminalHistory}
              onClick={() => setHistoryPanelOpen((value) => !value)}
              disabled={!canUseTerminalActions || !onApplyHistoryCommand}
              className="h-7 w-7 text-[11px]"
            >
              <History className="h-3 w-3" />
            </Button>
            {historyPanelOpen ? (
              <div className="app-surface-floating absolute right-0 top-10 z-30 w-[28rem] max-w-[calc(100vw-2rem)] rounded-xl p-2">
                <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  {labels.terminalHistory}
                </div>
                <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
                  {commandHistory.length > 0 ? (
                    commandHistory.map((entry) => (
                      <div key={entry.id} className="app-surface-dense flex items-start gap-2 rounded-lg px-2 py-2">
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left text-xs text-[color:var(--theme-text-primary)]"
                          onClick={() => {
                            onApplyHistoryCommand?.(entry.command, false);
                            setHistoryPanelOpen(false);
                          }}
                          title={entry.command}
                        >
                          <div className="truncate font-medium">{entry.command}</div>
                          <div className="mt-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                            {new Date(entry.recordedAt).toLocaleTimeString()}
                          </div>
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => {
                            onApplyHistoryCommand?.(entry.command, false);
                            setHistoryPanelOpen(false);
                          }}
                        >
                          {labels.pasteCommand}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => {
                            onApplyHistoryCommand?.(entry.command, true);
                            setHistoryPanelOpen(false);
                          }}
                        >
                          {labels.runCommand}
                        </Button>
                      </div>
                    ))
                  ) : (
                    <div className="px-2 py-4 text-xs text-[color:var(--theme-text-secondary)]">
                      {labels.historyEmpty}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
          <div className="relative" ref={portForwardLayerRef}>
            <Button
              variant="ghost"
              size="icon-sm"
              title={labels.forward}
              onClick={() => setPortForwardOpen((value) => !value)}
              disabled={!sessionId}
              className="h-7 w-7 text-[11px]"
            >
              <ArrowLeftRight className="h-3 w-3" />
            </Button>
            {portForwardOpen ? (
              <div className="absolute right-0 top-10 z-30 w-[26rem] max-w-[calc(100vw-3rem)]">
                <WorkspacePortForwardPanel isEnglish={isEnglish} sessionId={sessionId} />
              </div>
            ) : null}
          </div>
          <TransferPanel
            isEnglish={isEnglish}
            labels={{
              transfers: labels.transfer,
              clearCompleted: labels.clearDone,
              retry: labels.retry,
              dismiss: labels.dismiss,
              empty: labels.empty,
            }}
            transferPanelOpen={transferPanelOpen}
            transferPanelAnchor={transferPanelAnchor}
            transferLayerRef={transferLayerRef}
            transfers={transfers}
            clearCompletedTransfers={clearCompletedTransfers}
            retryTransfer={retryTransfer}
            cancelTransfer={cancelTransfer}
            dismissTransfer={dismissTransfer}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            title={collapsed ? labels.expandPanel : labels.collapsePanel}
            onClick={onToggleCollapsed}
            className="h-7 w-7 text-[11px]"
          >
            {collapsed ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </Button>
        </div>
      </div>
      {!collapsed ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {panelMode === "files" ? (
          <WorkspaceFileSelectionActions
            labels={labels}
            selectedCount={selectedCount}
            onBatchDownload={onBatchDownload}
            onBatchDelete={onBatchDelete}
          />
        ) : null}
      </div>
      ) : null}
    </div>
  );
}
