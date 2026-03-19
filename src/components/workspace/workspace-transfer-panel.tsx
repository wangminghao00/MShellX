"use client";

import type { MutableRefObject } from "react";
import { RotateCcw, StopCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@components/ui/button";
import type { SftpTransfer } from "@models/runtime/sftp";
import { cn } from "@utils/cn";
import { formatFileSize, transferStatusLabel } from "@models/workspace/remote-files-shared";

type TransferPanelProps = {
  isEnglish: boolean;
  labels: { transfers: string; clearCompleted: string; retry: string; dismiss: string; empty: string };
  transferPanelOpen: boolean;
  transferPanelAnchor?: { left: number; top: number } | null;
  transferLayerRef: MutableRefObject<HTMLDivElement | null>;
  transfers: SftpTransfer[];
  clearCompletedTransfers: () => void;
  retryTransfer: (transfer: SftpTransfer) => Promise<void>;
  cancelTransfer: (id: string) => Promise<void>;
  dismissTransfer: (id: string) => void;
};

export function TransferPanel({
  isEnglish,
  labels,
  transferPanelOpen,
  transferPanelAnchor,
  transferLayerRef,
  transfers,
  clearCompletedTransfers,
  retryTransfer,
  cancelTransfer,
  dismissTransfer,
}: TransferPanelProps) {
  return (
    <div className="relative" ref={transferLayerRef}>
      {transferPanelOpen ? (
        <div
          className="app-surface-floating fixed z-50 w-96 max-w-[calc(100vw-2rem)] rounded-2xl p-3"
          style={{ left: transferPanelAnchor?.left ?? 0, top: transferPanelAnchor?.top ?? 0 }}
        >
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-sm font-medium text-[var(--theme-text-primary)]">{labels.transfers}</h4>
            <Button variant="ghost" size="sm" onClick={clearCompletedTransfers} className="h-7 px-2 text-[11px]">
              {labels.clearCompleted}
            </Button>
          </div>
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {transfers.length > 0 ? transfers.map((transfer) => (
              <div key={transfer.id} className="rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[var(--theme-text-primary)]">{transfer.path}</div>
                    <div className="text-[10px] text-[var(--theme-text-secondary)]">{transfer.direction === "upload" ? (isEnglish ? "Upload" : "上传") : (isEnglish ? "Download" : "下载")}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    {transfer.status === "running" ? (
                      <Button variant="ghost" size="icon-sm" onClick={() => void cancelTransfer(transfer.id).catch((err) => toast.error(err instanceof Error ? err.message : String(err)))} title={isEnglish ? "Cancel" : "取消"} className="h-6 w-6">
                        <StopCircle className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {transfer.status === "failed" ? (
                      <Button variant="ghost" size="icon-sm" onClick={() => void retryTransfer(transfer).catch((err) => toast.error(err instanceof Error ? err.message : String(err)))} title={labels.retry} className="h-6 w-6">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {transfer.status !== "running" ? (
                      <Button variant="ghost" size="icon-sm" onClick={() => dismissTransfer(transfer.id)} title={labels.dismiss} className="h-6 w-6">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--theme-text-secondary)]">
                  <span>{transferStatusLabel(transfer, isEnglish)}</span>
                  <span>{formatFileSize(transfer.transferred)} / {formatFileSize(transfer.total)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]">
                  <div className={cn("h-full rounded-full transition-[width] duration-300", transfer.status === "failed" ? "bg-[color:var(--theme-error)]" : "bg-gradient-to-r from-[var(--theme-accent-primary)] to-[var(--theme-accent-secondary)]")} style={{ width: `${transfer.progress}%` }} />
                </div>
                {transfer.error ? <div className="mt-1 text-[10px] text-[color:var(--theme-error)]">{transfer.error}</div> : null}
              </div>
            )) : <div className="text-[var(--theme-text-secondary)] text-xs">{labels.empty}</div>}
          </div>
        </div>
      ) : null}
    </div>
  );
}
