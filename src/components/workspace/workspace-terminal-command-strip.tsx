"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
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
import { Input } from "@components/ui/input";

export type WorkspaceTerminalCommandStripProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
  sessionId?: string;
  connectionStatus?:
    | "idle"
    | "connecting"
    | "closing"
    | "close_failed"
    | "connected"
    | "reconnecting"
    | "degraded"
    | "disconnected"
    | "error";
  onReconnect?: () => void;
  onDisconnect?: () => void;
  onCopyTerminalSelection?: () => void;
  onPasteToTerminal?: () => void;
  onApplyHistoryCommand?: (command: string, submit?: boolean) => void;
  onOpenCommandHistory?: () => void;
  onOpenPortForwardDialog?: () => void;
  filePanelCollapsed?: boolean;
  onToggleFilePanelCollapsed?: () => void;
  className?: string;
  style?: CSSProperties;
};

export function WorkspaceTerminalCommandStrip({
  t,
  sessionId,
  connectionStatus,
  onReconnect,
  onDisconnect,
  onCopyTerminalSelection,
  onPasteToTerminal,
  onApplyHistoryCommand,
  onOpenCommandHistory,
  onOpenPortForwardDialog,
  filePanelCollapsed = false,
  onToggleFilePanelCollapsed,
  className,
  style,
}: WorkspaceTerminalCommandStripProps) {
  const [commandInput, setCommandInput] = useState("");

  const labels = useMemo(
    () => ({
      history: t("workspaceFiles.terminalHistory"),
      historyEmpty: t("workspaceFiles.historyEmpty"),
      pasteCommand: t("workspaceFiles.pasteCommand"),
      runCommand: t("workspaceFiles.runCommand"),
      copy: t("workspaceFiles.copyTerminalSelection"),
      paste: t("workspaceFiles.pasteToTerminal"),
      forward: t("workspaceFiles.forward"),
      collapsePanel: t("workspaceFiles.collapsePanel"),
      expandPanel: t("workspaceFiles.expandPanel"),
      disconnect: t("workspaceFiles.disconnect"),
      reconnect: t("workspaceFiles.reconnect"),
      command: t("workspaceFiles.commandLabel"),
      terminal: t("workspaceFiles.terminalLabel"),
      inputPlaceholder: t("workspaceFiles.commandInputPlaceholder"),
    }),
    [t],
  );

  const canUseTerminalActions = Boolean(sessionId);
  const connectedLike =
    connectionStatus === "connected" ||
    connectionStatus === "connecting" ||
    connectionStatus === "reconnecting" ||
    connectionStatus === "degraded";
  const terminalClosing = connectionStatus === "closing";
  const connectionButtonTitle = connectedLike ? labels.disconnect : labels.reconnect;
  const connectionAction = connectedLike ? onDisconnect : onReconnect;
  const connectionDisabled = terminalClosing
    ? true
    : connectedLike
      ? (!sessionId || !onDisconnect)
      : !onReconnect;

  return (
    <div
      className={[
        "pointer-events-auto inline-flex flex-nowrap items-center gap-1.5 overflow-hidden rounded-none border-0 bg-transparent px-0 py-0 text-xs shadow-none backdrop-blur-0",
        className ?? "",
      ].join(" ")}
      style={{ width: "min(100%, 60rem)", ...style }}
    >
      <div className="flex shrink-0 flex-nowrap items-center gap-1 px-0.5 leading-none text-[color:var(--theme-text-secondary)]">
        <span className="font-medium text-[color:var(--theme-text-primary)]">{labels.command}</span>
        <span className="opacity-35">/</span>
        <span>{labels.terminal}</span>
      </div>
      <div className="mx-0.5 h-4 w-px shrink-0 bg-[color:color-mix(in_srgb,var(--theme-border-primary)_24%,transparent)]" />
      <Input
        variant="ghost"
        size="sm"
        value={commandInput}
        onChange={(event) => setCommandInput(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          const nextCommand = commandInput.trim();
          if (!nextCommand || !onApplyHistoryCommand) return;
          onApplyHistoryCommand(nextCommand, true);
          setCommandInput("");
        }}
        placeholder={labels.inputPlaceholder}
        className="h-7 min-w-[22rem] flex-1 rounded-sm border-transparent bg-transparent px-2 text-inherit shadow-none hover:border-transparent focus-visible:border-[color:color-mix(in_srgb,var(--theme-border-primary)_28%,transparent)] focus-visible:ring-0"
      />
      <div className="mx-0.5 h-4 w-px shrink-0 bg-[color:color-mix(in_srgb,var(--theme-border-primary)_24%,transparent)]" />
      <div className="flex shrink-0 flex-nowrap items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon-sm"
          title={labels.history}
          onClick={onOpenCommandHistory}
          disabled={!canUseTerminalActions || !onOpenCommandHistory}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          <History className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon-sm"
          title={labels.forward}
          onClick={onOpenPortForwardDialog}
          disabled={!sessionId || !onOpenPortForwardDialog}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </Button>

        <div className="mx-0.5 h-4 w-px bg-[color:color-mix(in_srgb,var(--theme-border-primary)_24%,transparent)]" />

        <Button
          variant="ghost"
          size="icon-sm"
          title={labels.copy}
          onClick={onCopyTerminalSelection}
          disabled={!canUseTerminalActions || !onCopyTerminalSelection}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          <ClipboardCopy className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title={labels.paste}
          onClick={onPasteToTerminal}
          disabled={!canUseTerminalActions || !onPasteToTerminal}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title={connectionButtonTitle}
          onClick={connectionAction}
          disabled={connectionDisabled}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          {connectedLike ? <Unplug className="h-3.5 w-3.5" /> : <Plug className="h-3.5 w-3.5" />}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title={filePanelCollapsed ? labels.expandPanel : labels.collapsePanel}
          onClick={onToggleFilePanelCollapsed}
          disabled={!onToggleFilePanelCollapsed}
          className="h-6 w-6 rounded-sm text-inherit text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_60%,transparent)]"
        >
          {filePanelCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}
