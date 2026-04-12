"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Camera,
  ClipboardCopy,
  ListTree,
  Pause,
  Play,
  Power,
  Printer,
  RefreshCcw,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Video,
} from "lucide-react";
import { toast } from "@components/ui/notify";
import { Button } from "@components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@components/ui/dialog";
import { Input } from "@components/ui/input";
import { cn } from "@utils/cn";

type DesktopSessionToolbarProps = {
  text: Record<string, string>;
  displayPaused: boolean;
  isRecording: boolean;
  recordingControlEnabled: boolean;
  eventLog: string[];
  onRefresh: () => void;
  onFullRefresh: () => void;
  onTogglePause: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onScreenshot: () => void;
  onPrint: () => void;
  printingEnabled: boolean;
  onToggleRecording: () => void;
  onClearEventLog: () => void;
  floating?: boolean;
  className?: string;
};

export function DesktopSessionToolbar({
  text,
  displayPaused,
  isRecording,
  recordingControlEnabled,
  eventLog,
  onRefresh,
  onFullRefresh,
  onTogglePause,
  onReconnect,
  onDisconnect,
  onScreenshot,
  onPrint,
  printingEnabled,
  onToggleRecording,
  onClearEventLog,
  floating = false,
  className,
}: DesktopSessionToolbarProps) {
  const [logOpen, setLogOpen] = useState(false);
  const floatingActions = [
    {
      id: "refresh",
      label: text.refresh,
      icon: <RefreshCcw className="h-4 w-4" />,
      onClick: onRefresh,
      variant: "secondary" as const,
      disabled: false,
    },
    {
      id: "full-refresh",
      label: text.full,
      icon: <RotateCcw className="h-4 w-4" />,
      onClick: onFullRefresh,
      variant: "secondary" as const,
      disabled: false,
    },
    {
      id: "pause",
      label: displayPaused ? text.resume : text.pause,
      icon: displayPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />,
      onClick: onTogglePause,
      variant: "secondary" as const,
      disabled: false,
    },
    {
      id: "reconnect",
      label: text.reconnect,
      icon: <RefreshCw className="h-4 w-4" />,
      onClick: onReconnect,
      variant: "outline" as const,
      disabled: false,
    },
    {
      id: "disconnect",
      label: text.disconnect,
      icon: <Power className="h-4 w-4" />,
      onClick: onDisconnect,
      variant: "outline" as const,
      disabled: false,
    },
    {
      id: "screenshot",
      label: text.screenshot,
      icon: <Camera className="h-4 w-4" />,
      onClick: onScreenshot,
      variant: "secondary" as const,
      disabled: false,
    },
    {
      id: "print",
      label: text.print,
      icon: <Printer className="h-4 w-4" />,
      onClick: onPrint,
      variant: "secondary" as const,
      disabled: !printingEnabled,
    },
    {
      id: "log",
      label: text.log,
      icon: <ListTree className="h-4 w-4" />,
      onClick: () => setLogOpen(true),
      variant: "secondary" as const,
      disabled: false,
    },
    {
      id: "recording",
      label: isRecording ? text.stop : text.record,
      icon: <Video className="h-4 w-4" />,
      onClick: onToggleRecording,
      variant: "secondary" as const,
      disabled: !recordingControlEnabled,
    },
  ];
  const floatingPrimaryActions = floatingActions.slice(0, 5);
  const floatingUtilityActions = floatingActions.slice(5);

  if (floating) {
    return (
      <>
        <div className={cn("group pointer-events-none flex h-0 w-full justify-center", className)}>
          <div className="pointer-events-auto relative flex flex-col items-center">
            <div className="flex h-4 items-start justify-center">
              <div className="flex h-3 w-18 items-center justify-center rounded-b-full border border-t-0 border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_72%,black_28%)] px-3 shadow-[0_10px_22px_color-mix(in_srgb,black_22%,transparent)] backdrop-blur-xl transition-all duration-200 group-hover:h-4 group-focus-within:h-4">
                <div className="h-1 w-9 rounded-full bg-[color:color-mix(in_srgb,var(--theme-text-tertiary)_90%,transparent)]" />
              </div>
            </div>
            <div className="origin-top -translate-y-2 scale-y-0 opacity-0 transition-all duration-200 ease-out group-hover:translate-y-0 group-hover:scale-y-100 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:scale-y-100 group-focus-within:opacity-100">
              <div className="mt-1 overflow-hidden rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_68%,black_32%)] text-[color:var(--theme-text-primary)] shadow-[0_18px_42px_color-mix(in_srgb,black_28%,transparent)] backdrop-blur-xl">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,color-mix(in_srgb,white_28%,transparent),transparent)]" />
                <div className="flex max-w-full items-center gap-1 overflow-x-auto px-2 pt-2 pb-2">
                  <div className="flex items-center gap-1 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_76%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_58%,transparent)] px-1.5 py-1">
                    {floatingPrimaryActions.map((action) => (
                      <Button
                        key={action.id}
                        type="button"
                        size="icon-sm"
                        variant={action.variant}
                        className={cn(
                          "rounded-xl border-0 bg-transparent text-[color:var(--theme-text-secondary)] shadow-none hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_78%,transparent)] hover:text-[color:var(--theme-text-primary)]",
                          action.id === "disconnect"
                            ? "hover:bg-[color:color-mix(in_srgb,var(--theme-error)_18%,transparent)] hover:text-[color:var(--theme-error)]"
                            : "",
                        )}
                        onClick={action.onClick}
                        title={action.label}
                        aria-label={action.label}
                        disabled={action.disabled}
                      >
                        {action.icon}
                      </Button>
                    ))}
                  </div>
                  <div className="h-7 w-px shrink-0 bg-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)]" />
                  <div className="flex items-center gap-1 rounded-[18px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_76%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_58%,transparent)] px-1.5 py-1">
                    {floatingUtilityActions.map((action) => (
                      <Button
                        key={action.id}
                        type="button"
                        size="icon-sm"
                        variant={action.variant}
                        className={cn(
                          "rounded-xl border-0 bg-transparent text-[color:var(--theme-text-secondary)] shadow-none hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_78%,transparent)] hover:text-[color:var(--theme-text-primary)]",
                          action.id === "recording" && isRecording
                            ? "text-[color:var(--theme-error)]"
                            : "",
                        )}
                        onClick={action.onClick}
                        title={action.label}
                        aria-label={action.label}
                        disabled={action.disabled}
                      >
                        {action.icon}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-center gap-2 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_76%,transparent)] px-3 py-1.5 text-[10px] text-[color:var(--theme-text-secondary)]">
                  <span className="inline-flex h-1.5 w-1.5 rounded-full bg-[color:var(--theme-accent-primary)] shadow-[0_0_10px_color-mix(in_srgb,var(--theme-accent-primary)_72%,transparent)]" />
                  <span>{displayPaused ? text.resume : text.pause}</span>
                  <span className="text-[color:var(--theme-text-tertiary)]">/</span>
                  <span>{isRecording ? text.stop : text.record}</span>
                  {eventLog.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto rounded-full px-2 py-0.5 text-[10px] text-[color:var(--theme-text-secondary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-hover)_76%,transparent)] hover:text-[color:var(--theme-text-primary)]"
                      onClick={() => setLogOpen(true)}
                    >
                      {text.log} {eventLog.length}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
        {logOpen ? (
          <DesktopSessionLogDialog
            open
            onOpenChange={setLogOpen}
            title={text.logTitle}
            description={text.logDescription}
            emptyLabel={text.noViewerEvents}
            eventLog={eventLog}
            searchPlaceholder={text.logSearchPlaceholder}
            copyLabel={text.copyLog}
            clearLabel={text.clearLog}
            copySuccessLabel={text.logCopied}
            copyErrorLabel={text.logCopyFailed}
            noMatchesLabel={text.noLogMatches}
            onClearEventLog={onClearEventLog}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <div className={cn("rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-3", className)}>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" className="rounded-full" onClick={onRefresh}>
            <RefreshCcw className="mr-2 h-4 w-4" />{text.refresh}
          </Button>
          <Button size="sm" variant="secondary" className="rounded-full" onClick={onFullRefresh}>
            <RotateCcw className="mr-2 h-4 w-4" />{text.full}
          </Button>
          <Button size="sm" variant="secondary" className="rounded-full" onClick={onTogglePause}>
            {displayPaused ? <Play className="mr-2 h-4 w-4" /> : <Pause className="mr-2 h-4 w-4" />}
            {displayPaused ? text.resume : text.pause}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" onClick={onReconnect}>
            {text.reconnect}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" onClick={onDisconnect}>
            {text.disconnect}
          </Button>
          <Button size="sm" variant="secondary" className="rounded-full" onClick={onScreenshot}>
            <Camera className="mr-2 h-4 w-4" />{text.screenshot}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={onPrint}
            disabled={!printingEnabled}
          >
            <Printer className="mr-2 h-4 w-4" />{text.print}
          </Button>
          <Button size="sm" variant="secondary" className="rounded-full" onClick={() => setLogOpen(true)}>
            <ListTree className="mr-2 h-4 w-4" />{text.log}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={onToggleRecording}
            disabled={!recordingControlEnabled}
          >
            <Video className="mr-2 h-4 w-4" />{isRecording ? text.stop : text.record}
          </Button>
        </div>
      </div>
      {logOpen ? (
        <DesktopSessionLogDialog
          open
          onOpenChange={setLogOpen}
          title={text.logTitle}
          description={text.logDescription}
          emptyLabel={text.noViewerEvents}
          eventLog={eventLog}
          searchPlaceholder={text.logSearchPlaceholder}
          copyLabel={text.copyLog}
          clearLabel={text.clearLog}
          copySuccessLabel={text.logCopied}
          copyErrorLabel={text.logCopyFailed}
          noMatchesLabel={text.noLogMatches}
          onClearEventLog={onClearEventLog}
        />
      ) : null}
    </>
  );
}

type DesktopSessionLogDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  emptyLabel: string;
  eventLog: string[];
  searchPlaceholder: string;
  copyLabel: string;
  clearLabel: string;
  copySuccessLabel: string;
  copyErrorLabel: string;
  noMatchesLabel: string;
  onClearEventLog: () => void;
};

function DesktopSessionLogDialog({
  open,
  onOpenChange,
  title,
  description: _description,
  emptyLabel,
  eventLog,
  searchPlaceholder,
  copyLabel,
  clearLabel,
  copySuccessLabel,
  copyErrorLabel,
  noMatchesLabel,
  onClearEventLog,
}: DesktopSessionLogDialogProps) {
  const [query, setQuery] = useState("");
  void _description;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setQuery("");
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredEventLog = useMemo(() => {
    if (!normalizedQuery) {
      return eventLog.map((entry, index) => ({ entry, index }));
    }
    return eventLog
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.toLocaleLowerCase().includes(normalizedQuery));
  }, [eventLog, normalizedQuery]);

  const handleCopy = () => {
    if (filteredEventLog.length === 0) {
      return;
    }
    const payload = filteredEventLog
      .map(
        ({ entry, index }) =>
          `#${String(eventLog.length - index).padStart(3, "0")} ${entry}`,
      )
      .join("\n");

    void navigator.clipboard.writeText(payload)
      .then(() => {
        toast.success(copySuccessLabel);
      })
      .catch(() => {
        toast.error(copyErrorLabel);
      });
  };

  const handleClear = () => {
    setQuery("");
    onClearEventLog();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="app-surface-overlay flex h-[min(72vh,34rem)] !w-[calc(100vw-2rem)] sm:!w-[43.333rem] flex-col overflow-hidden sm:h-[34rem] !max-w-[43.333rem] rounded-[18px] p-0 text-[color:var(--theme-text-primary)]">
        <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-4 pr-12">
          <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
          <div className="mt-3 flex flex-col gap-2">
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              leftIcon={<Search className="h-4 w-4" />}
              className="h-9 text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[color:var(--theme-text-tertiary)]">
                {filteredEventLog.length}/{eventLog.length}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-full"
                  onClick={handleCopy}
                  disabled={filteredEventLog.length === 0}
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  {copyLabel}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-full border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_12%,transparent)] hover:text-[color:var(--theme-error)]"
                  onClick={handleClear}
                  disabled={eventLog.length === 0}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {clearLabel}
                </Button>
              </div>
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-0 py-0">
          {eventLog.length === 0 ? (
            <div className="flex h-full items-center justify-center px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {emptyLabel}
            </div>
          ) : filteredEventLog.length === 0 ? (
            <div className="flex h-full items-center justify-center px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {noMatchesLabel}
            </div>
          ) : (
            <div className="font-mono text-[13px] leading-6 text-[color:var(--theme-text-secondary)]">
              {filteredEventLog.map(({ entry, index }) => (
                <div
                  key={`${entry}-${index}`}
                  className={cn(
                    "grid grid-cols-[56px_minmax(0,1fr)] gap-3 border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] px-4 py-3",
                    index % 2 === 0
                      ? "bg-transparent"
                      : "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_42%,transparent)]",
                  )}
                >
                  <span className="select-none text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-tertiary)]">
                    #{String(eventLog.length - index).padStart(3, "0")}
                  </span>
                  <span className="min-w-0 whitespace-pre-wrap break-words">
                    {entry}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
