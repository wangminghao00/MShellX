"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowRightLeft,
  ClipboardCopy,
  FolderCog,
  LoaderCircle,
  Map,
  Network,
  Rocket,
  RotateCcw,
  Server,
  StopCircle,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import { useSftpTransferController } from "@hooks/runtime/use-sftp-transfer-controller";
import type { SftpTransfer } from "@models/runtime/sftp";
import { cn } from "@utils/cn";
import { formatFileSize } from "@utils/file-format";
import {
  escapePowerShellSingleQuotes,
  escapeShellSingleQuotes,
  isWindowsTargetOs,
} from "@utils/shell-command";
import { useI18n } from "@hooks/app/use-i18n";

type WorkspaceSessionToolsPanelProps = {
  sessionId?: string;
  connectionName?: string;
  connectionIp?: string;
  connectionOs?: string;
  defaultDownloadPath?: string;
  onOpenSystemInfo?: () => void;
  onOpenProcessManager?: () => void;
  onOpenSpeedTestDialog?: () => void;
  onOpenPortForwardDialog?: () => void;
  onRunTerminalCommand?: (command: string, submit?: boolean) => void;
};

function buildTracerouteCommand(target: string, remoteOs?: string) {
  if (isWindowsTargetOs(remoteOs)) {
    const safeTarget = escapePowerShellSingleQuotes(target.trim() || "223.5.5.5");
    return `powershell -NoProfile -Command "$target='${safeTarget}'; if (Get-Command tracert -ErrorAction SilentlyContinue) { tracert -d -h 8 $target } elseif (Get-Command Test-NetConnection -ErrorAction SilentlyContinue) { Test-NetConnection -ComputerName $target -TraceRoute } elseif (Get-Command ping -ErrorAction SilentlyContinue) { ping -n 4 $target } else { Write-Output 'tracert/ping unavailable' }"`;
  }
  const safeTarget = escapeShellSingleQuotes(target.trim() || "223.5.5.5");
  return `sh -lc 'target='\"'\"'${safeTarget}'\"'\"'; if command -v traceroute >/dev/null 2>&1; then traceroute -m 8 \"$target\"; elif command -v tracepath >/dev/null 2>&1; then tracepath \"$target\"; elif command -v ping >/dev/null 2>&1; then ping -c 4 \"$target\"; else echo traceroute/tracepath/ping unavailable; fi'`;
}

export function WorkspaceSessionToolsPanel({
  sessionId,
  connectionName,
  connectionIp,
  connectionOs,
  defaultDownloadPath,
  onOpenSystemInfo,
  onOpenProcessManager,
  onOpenSpeedTestDialog,
  onOpenPortForwardDialog,
  onRunTerminalCommand,
}: WorkspaceSessionToolsPanelProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [runningAction, setRunningAction] = useState<"traceroute" | null>(null);
  const {
    transfers,
    retryTransfer,
    clearCompletedTransfers,
    cancelTransfer,
    dismissTransfer,
  } = useSftpTransferController(sessionId);
  const actionButtonClass =
    "h-8 justify-start rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2.5 text-[11px] text-[color:var(--theme-text-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_86%,transparent)]";

  const labels = useMemo(
    () => ({
      routeTrace: t("workspaceSessionTools.routeTrace"),
      processManager: t("workspaceSessionTools.processManager"),
      networkMonitor: t("workspaceSessionTools.networkMonitor"),
      speedTest: t("workspaceSessionTools.speedTest"),
      portForward: t("workspaceSessionTools.portForward"),
      currentDownload: t("workspaceSessionTools.currentDownload"),
      openSettings: t("workspaceSessionTools.openSettings"),
      copyPath: t("workspaceSessionTools.copyPath"),
      transferRecords: t("workspaceSessionTools.transferRecords"),
      noSession: t("workspaceSessionTools.noSession"),
      noTransfers: t("workspaceSessionTools.noTransfers"),
      clearCompleted: t("workspaceSessionTools.clearCompleted"),
      retry: t("workspaceSessionTools.retry"),
      dismiss: t("workspaceSessionTools.dismiss"),
      cancel: t("workspaceSessionTools.cancel"),
      runInTerminal: t("workspaceSessionTools.runInTerminal"),
      statusRunning: t("workspaceSessionTools.statusRunning"),
      statusCompleted: t("workspaceSessionTools.statusCompleted"),
      statusFailed: t("workspaceSessionTools.statusFailed"),
      statusCanceled: t("workspaceSessionTools.statusCanceled"),
    }),
    [t],
  );

  const primaryConnectionLabel =
    connectionName || connectionIp || t("workspace.currentSession");
  const secondaryConnectionLabel =
    connectionName && connectionIp && connectionName !== connectionIp
      ? connectionIp
      : null;
  const routeTraceTarget = connectionIp?.trim() || connectionName?.trim() || "223.5.5.5";
  const resolvedDownloadPath =
    defaultDownloadPath?.trim() ||
    t("workspaceSessionTools.askEveryTime");

  const runInTerminal = async (
    action: "traceroute",
    command: string,
  ) => {
    if (!sessionId) {
      toast.info(labels.noSession);
      return;
    }
    if (!onRunTerminalCommand) {
      toast.info(labels.noSession);
      return;
    }
    setRunningAction(action);
    try {
      onRunTerminalCommand(command, true);
      toast.success(labels.runInTerminal);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setRunningAction(null);
    }
  };

  const handleClearCompleted = async () => {
    try {
      await clearCompletedTransfers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCancelTransfer = async (id: string) => {
    try {
      await cancelTransfer(id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const handleRetryTransfer = async (transfer: SftpTransfer) => {
    try {
      await retryTransfer(transfer);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const transferStatusLabel = (transfer: SftpTransfer) => {
    if (transfer.status === "running") return labels.statusRunning;
    if (transfer.status === "completed") return labels.statusCompleted;
    if (transfer.status === "canceled") return labels.statusCanceled;
    return labels.statusFailed;
  };

  return (
    <section className="px-2.5 py-2.5">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-2.5 py-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_16%,transparent)] text-[var(--theme-accent-primary)]">
              <Server className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium text-[color:var(--theme-text-primary)]">
                {primaryConnectionLabel}
              </div>
              {secondaryConnectionLabel ? (
                <div className="truncate text-[11px] text-[color:var(--theme-text-secondary)]">
                  {secondaryConnectionLabel}
                </div>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 rounded-lg px-2.5 text-[11px]"
            onClick={() =>
              void runInTerminal(
                "traceroute",
                buildTracerouteCommand(routeTraceTarget, connectionOs),
              )
            }
            disabled={!sessionId || runningAction === "traceroute"}
          >
            {runningAction === "traceroute" ? (
              <LoaderCircle className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Map className="mr-1 h-4 w-4" />
            )}
            {labels.routeTrace}
          </Button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={actionButtonClass}
            onClick={onOpenProcessManager}
            disabled={!sessionId}
          >
            <Activity className="mr-1.5 h-4 w-4" />
            {labels.processManager}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={actionButtonClass}
            onClick={onOpenSystemInfo}
            disabled={!sessionId}
          >
            <Network className="mr-1.5 h-4 w-4" />
            {labels.networkMonitor}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={actionButtonClass}
            onClick={onOpenSpeedTestDialog}
            disabled={!sessionId}
          >
            <Rocket className="mr-1.5 h-4 w-4" />
            {labels.speedTest}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={actionButtonClass}
            onClick={onOpenPortForwardDialog}
            disabled={!sessionId}
          >
            <ArrowRightLeft className="mr-1.5 h-4 w-4" />
            {labels.portForward}
          </Button>
        </div>

        <div className="border-t border-[color:var(--theme-border-primary)] pt-2.5">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
            {labels.currentDownload}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 truncate rounded-lg bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_82%,transparent)] px-2.5 py-2 text-[12px] text-[color:var(--theme-text-primary)]">
              {resolvedDownloadPath}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-8 w-8 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]"
              onClick={() => {
                if (!defaultDownloadPath?.trim()) {
                  toast.info(resolvedDownloadPath);
                  return;
                }
                void navigator.clipboard
                  .writeText(defaultDownloadPath)
                  .then(() => {
                    toast.success(labels.copyPath);
                  });
              }}
              title={labels.copyPath}
            >
              <ClipboardCopy className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="h-8 w-8 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]"
              onClick={() => router.push("/settings/system")}
              title={labels.openSettings}
            >
              <FolderCog className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="border-t border-[color:var(--theme-border-primary)] pt-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
              {labels.transferRecords}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => void handleClearCompleted()}
              disabled={!sessionId}
            >
              {labels.clearCompleted}
            </Button>
          </div>
          {transfers.length > 0 ? (
            <div className="h-[132px] overflow-y-auto pr-1 [scrollbar-gutter:stable]">
              <div className="divide-y divide-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]">
              {transfers.map((transfer) => (
                <div
                  key={transfer.id}
                  className="py-2 first:pt-0 last:pb-0"
                >
                  <div className="mb-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[10px] text-[color:var(--theme-text-secondary)]">
                          {transfer.direction === "upload"
                            ? t("workspaceSessionTools.uploadShort")
                            : t("workspaceSessionTools.downloadShort")}
                        </span>
                        <div className="truncate text-xs font-medium text-[color:var(--theme-text-primary)]">
                          {transfer.path}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {transfer.status === "running" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="h-6 w-6"
                          onClick={() => void handleCancelTransfer(transfer.id)}
                          title={labels.cancel}
                        >
                          <StopCircle className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      {transfer.status === "failed" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="h-6 w-6"
                          onClick={() => void handleRetryTransfer(transfer)}
                          title={labels.retry}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      {transfer.status !== "running" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="h-6 w-6"
                          onClick={() => dismissTransfer(transfer.id)}
                          title={labels.dismiss}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-[color:var(--theme-text-secondary)]">
                    <span>{transferStatusLabel(transfer)}</span>
                    <span>
                      {formatFileSize(transfer.transferred)} /{" "}
                      {formatFileSize(transfer.total)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300",
                        transfer.status === "failed"
                          ? "bg-[color:var(--theme-error)]"
                          : "bg-gradient-to-r from-[var(--theme-accent-primary)] to-[var(--theme-accent-secondary)]",
                      )}
                      style={{ width: `${transfer.progress}%` }}
                    />
                  </div>
                  {transfer.error ? (
                    <div className="mt-1 text-[10px] text-[color:var(--theme-error)]">
                      {transfer.error}
                    </div>
                  ) : null}
                </div>
              ))}
              </div>
            </div>
          ) : (
            <div className="flex h-[132px] items-center justify-center text-xs text-[color:var(--theme-text-secondary)]">
              {sessionId ? labels.noTransfers : labels.noSession}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
