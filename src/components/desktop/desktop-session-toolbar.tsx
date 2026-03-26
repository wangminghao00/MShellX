"use client";

import { useState } from "react";
import {
  Camera,
  ListTree,
  Pause,
  Play,
  Power,
  Printer,
  RefreshCcw,
  RefreshCw,
  RotateCcw,
  Video,
} from "lucide-react";
import { Button } from "@components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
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
        <DesktopSessionLogDialog
          open={logOpen}
          onOpenChange={setLogOpen}
          title={text.logTitle}
          description={text.logDescription}
          emptyLabel={text.noViewerEvents}
          eventLog={eventLog}
        />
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
      <DesktopSessionLogDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        title={text.logTitle}
        description={text.logDescription}
        emptyLabel={text.noViewerEvents}
        eventLog={eventLog}
      />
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
};

function DesktopSessionLogDialog({
  open,
  onOpenChange,
  title,
  description,
  emptyLabel,
  eventLog,
}: DesktopSessionLogDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-surface-overlay w-[min(92vw,44rem)] max-w-none rounded-[20px] p-0 text-[color:var(--theme-text-primary)]">
        <div className="border-b border-[color:var(--theme-border-primary)] px-5 py-4 pr-12">
          <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
            {description}
          </DialogDescription>
        </div>
        <div className="max-h-[min(60vh,34rem)] space-y-2 overflow-auto px-5 py-4">
          {eventLog.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[color:var(--theme-border-primary)] px-4 py-6 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {emptyLabel}
            </div>
          ) : (
            eventLog.map((entry, index) => (
              <div
                key={`${entry}-${index}`}
                className="rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] px-4 py-3 text-sm text-[color:var(--theme-text-secondary)]"
              >
                {entry}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
