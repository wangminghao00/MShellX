"use client";

import { useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import type { ProcessInfo, SystemInfoSnapshot } from "@hooks/runtime/use-system-monitor";
import { WorkspaceSystemInfoPanel } from "./workspace-system-info-panel";
import { WorkspaceProcessManagerPanel } from "./workspace-process-manager-panel";

type SessionMeta = {
  nodeName?: string;
  nodeIp?: string;
  sessionId?: string;
};

type SystemInfoPanelDialogProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: SystemInfoSnapshot | null;
  onRefresh: () => Promise<unknown>;
  sessionMeta?: SessionMeta;
};

export function WorkspaceSystemInfoPanelDialog({
  t,
  open,
  onOpenChange,
  snapshot,
  onRefresh,
  sessionMeta,
}: SystemInfoPanelDialogProps) {
  useEffect(() => {
    if (!open) return;
    void onRefresh();
  }, [onRefresh, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="app-surface-overlay h-[min(82vh,690px)] w-[min(94vw,740px)] max-w-none !overflow-y-hidden overflow-x-hidden rounded-[20px] p-4 text-[color:var(--theme-text-primary)] lg:w-[min(46vw,740px)]"
      >
        <div className="mb-2 border-b border-[color:var(--theme-border-primary)] pb-2">
          <DialogTitle className="w-full text-center text-sm font-semibold tracking-[0.08em]">
            {t("workspace.systemInfoCurrent")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-center text-xs text-[color:var(--theme-text-secondary)]">
            {sessionMeta?.nodeIp ?? "-"}
          </DialogDescription>
        </div>
        <div className="h-[calc(100%-2.75rem)] min-h-0 overflow-hidden">
          <WorkspaceSystemInfoPanel snapshot={snapshot} sessionMeta={sessionMeta} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

type ProcessManagerPanelDialogProps = {
  t: (key: string, params?: Record<string, string | number>) => string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  processes: ProcessInfo[];
  detailPage: {
    total: number;
    stats: {
      running: number;
      sleeping: number;
      zombie: number;
      cpuHot: number;
      memoryHeavy: number;
      avgCpu: number;
      totalMemory: number;
    };
  } | null;
  query: string;
  sortKey: string;
  sortDirection: string;
  statusFilter: string;
  page: number;
  onQueryChange: (value: string) => void;
  onSortKeyChange: (value: string) => void;
  onSortDirectionChange: (value: string) => void;
  onStatusFilterChange: (value: string) => void;
  onPageChange: (value: number) => void;
  onRefresh: () => Promise<unknown>;
  onKill: (pid: number) => Promise<boolean>;
  sessionMeta?: SessionMeta;
};

export function WorkspaceProcessManagerPanelDialog({
  t,
  open,
  onOpenChange,
  processes,
  detailPage,
  query,
  sortKey,
  sortDirection,
  statusFilter,
  page,
  onQueryChange,
  onSortKeyChange,
  onSortDirectionChange,
  onStatusFilterChange,
  onPageChange,
  onRefresh,
  onKill,
  sessionMeta,
}: ProcessManagerPanelDialogProps) {
  useEffect(() => {
    if (!open) return;
    void onRefresh();
  }, [onRefresh, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="app-surface-overlay h-[min(68vh,620px)] w-[min(94vw,740px)] max-w-none overflow-hidden rounded-[20px] p-4 text-[color:var(--theme-text-primary)] lg:w-[min(46vw,740px)]"
      >
        <div className="mb-3 border-b border-[color:var(--theme-border-primary)] pb-3">
          <DialogTitle className="text-center text-sm font-semibold tracking-[0.08em]">
            {t("workspace.processManagerCurrent")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-center text-xs text-[color:var(--theme-text-secondary)]">
            {sessionMeta?.nodeIp ?? "-"}
          </DialogDescription>
        </div>
        <div className="h-[calc(100%-3.25rem)] min-h-0">
          <WorkspaceProcessManagerPanel
            t={t}
            processes={processes}
            detailPage={detailPage}
            query={query}
            sortKey={sortKey}
            sortDirection={sortDirection}
            statusFilter={statusFilter}
            page={page}
            onQueryChange={onQueryChange}
            onSortKeyChange={onSortKeyChange}
            onSortDirectionChange={onSortDirectionChange}
            onStatusFilterChange={onStatusFilterChange}
            onPageChange={onPageChange}
            onRefresh={onRefresh}
            onKill={async (pid) => {
              const ok = await onKill(pid);
              if (ok) await onRefresh();
              return ok;
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
