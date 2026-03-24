"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Cpu, HardDrive, Network, RefreshCw, Search, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import type { ProcessInfo, SystemInfoSnapshot } from "@hooks/runtime/use-system-monitor";
import { cn } from "@utils/cn";
import { WorkspaceSystemInfoPanel } from "./workspace-system-info-panel";
import { WorkspaceProcessManagerPanel } from "./workspace-process-manager-panel";

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 10 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m`;
}

function percent(used: number, total: number) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.round((used / total) * 100);
}

type SessionMeta = {
  nodeName?: string;
  nodeIp?: string;
  sessionId?: string;
};

type SystemInfoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: SystemInfoSnapshot | null;
  sessionMeta?: SessionMeta;
};

export function WorkspaceSystemInfoDialog({ open, onOpenChange, snapshot, sessionMeta }: SystemInfoDialogProps) {
  const stats = useMemo(() => {
    const diskTotal = (snapshot?.disks ?? []).reduce((sum, disk) => sum + disk.total, 0);
    const diskAvailable = (snapshot?.disks ?? []).reduce((sum, disk) => sum + disk.available, 0);
    const netTotal = (snapshot?.network ?? []).reduce(
      (acc, item) => {
        acc.rx += item.received;
        acc.tx += item.transmitted;
        return acc;
      },
      { rx: 0, tx: 0 }
    );
    return {
      cpu: Math.round(snapshot?.cpu.usage ?? 0),
      memory: percent(snapshot?.memory.used ?? 0, snapshot?.memory.total ?? 0),
      swap: percent(snapshot?.memory.swapUsed ?? 0, snapshot?.memory.swapTotal ?? 0),
      disk: percent(diskTotal - diskAvailable, diskTotal),
      netTotal,
    };
  }, [snapshot]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-surface-overlay max-w-6xl rounded-[20px] p-0 text-[color:var(--theme-text-primary)]">
        <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
          <DialogTitle className="text-sm font-semibold">System Info (Current Session)</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
            {sessionMeta?.nodeIp ?? "-"}
          </DialogDescription>
        </div>

        <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "CPU", value: `${stats.cpu}%`, icon: Cpu },
            { label: "Memory", value: `${stats.memory}%`, icon: Activity },
            { label: "Swap", value: `${stats.swap}%`, icon: HardDrive },
            { label: "Disk", value: `${stats.disk}%`, icon: HardDrive },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="app-interactive-surface app-surface-dense rounded-xl p-3">
                <div className="mb-1 flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </div>
                <div className="text-lg font-semibold">{item.value}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 px-4 pb-4 xl:grid-cols-[1.2fr_1fr]">
          <div className="app-interactive-surface app-surface-dense rounded-xl p-3">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">Host & Runtime</h4>
            <div className="grid gap-2 text-xs md:grid-cols-2">
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Host: {snapshot?.hostname ?? "-"}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">OS: {snapshot?.osName ?? "-"}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Kernel: {snapshot?.kernelVersion ?? "-"}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Arch: {snapshot?.architecture ?? "-"}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Uptime: {formatUptime(snapshot?.uptime ?? 0)}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Load: {snapshot?.loadAverage ?? "0.00, 0.00, 0.00"}</div>
            </div>
          </div>

          <div className="app-interactive-surface app-surface-dense rounded-xl p-3">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">Network & Storage</h4>
            <div className="space-y-2 text-xs">
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Total RX: {formatBytes(stats.netTotal.rx)}</div>
              <div className="app-surface-dense rounded-lg px-2.5 py-2">Total TX: {formatBytes(stats.netTotal.tx)}</div>
              {(snapshot?.disks ?? []).slice(0, 4).map((disk) => (
                <div key={disk.mountPoint} className="app-surface-dense rounded-lg px-2.5 py-2">
                  {disk.mountPoint}: {formatBytes(disk.available)} / {formatBytes(disk.total)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type ProcessManagerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  processes: ProcessInfo[];
  onRefresh: () => void;
  onKill: (pid: number) => Promise<boolean>;
  sessionMeta?: SessionMeta;
};

export function WorkspaceProcessManagerDialog({ open, onOpenChange, processes, onRefresh, onKill, sessionMeta }: ProcessManagerDialogProps) {
  const [query, setQuery] = useState("");
  const [busyPid, setBusyPid] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const next = processes.filter((p) => {
      if (!normalized) return true;
      return p.name.toLowerCase().includes(normalized) || String(p.pid).includes(normalized);
    });
    next.sort((a, b) => b.cpuUsage - a.cpuUsage);
    return next;
  }, [processes, query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-surface-overlay max-w-6xl rounded-[20px] p-0 text-[color:var(--theme-text-primary)]">
        <div className="border-b border-[color:var(--theme-border-primary)] px-4 py-3">
          <DialogTitle className="text-sm font-semibold">Process Manager (Current Session)</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
            {sessionMeta?.nodeName ?? "Remote Node"} / {sessionMeta?.nodeIp ?? "-"} / {sessionMeta?.sessionId ?? "-"}
          </DialogDescription>
        </div>

        <div className="flex items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-4 py-3">
          <label className="relative w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[color:var(--theme-text-secondary)]" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} className="h-9 pl-8 text-xs" placeholder="Search process name / pid" />
          </label>
          <Button variant="ghost" size="sm" onClick={onRefresh} className="h-9 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]">
            <RefreshCw className="mr-1 h-3.5 w-3.5" />Refresh
          </Button>
        </div>

        <div className="grid gap-3 p-4 md:grid-cols-3">
          <div className="app-interactive-surface app-surface-dense rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">Total</div>
            <div className="mt-1 text-xl font-semibold">{processes.length}</div>
          </div>
          <div className="app-interactive-surface app-surface-dense rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">CPU Hot (&gt;10%)</div>
            <div className="mt-1 text-xl font-semibold">{processes.filter((p) => p.cpuUsage > 10).length}</div>
          </div>
          <div className="app-interactive-surface app-surface-dense rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">Memory Heavy (&gt;256MB)</div>
            <div className="mt-1 text-xl font-semibold">{processes.filter((p) => p.memory > 256 * 1024).length}</div>
          </div>
        </div>

        <div className="max-h-[60vh] overflow-auto px-4 pb-4">
          <div className="space-y-2">
            {filtered.map((proc) => (
              <div key={proc.pid} className="app-interactive-surface app-surface-dense grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 rounded-xl px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium">{proc.name}</div>
                  <div className="text-[color:var(--theme-text-secondary)]">PID {proc.pid} / {proc.status}</div>
                </div>
                <div className="inline-flex items-center gap-1 text-[color:var(--theme-text-secondary)]"><Cpu className="h-3.5 w-3.5" />{proc.cpuUsage.toFixed(1)}%</div>
                <div className="inline-flex items-center gap-1 text-[color:var(--theme-text-secondary)]"><Network className="h-3.5 w-3.5" />{Math.round(proc.memory / 1024)}MB</div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyPid === proc.pid}
                  onClick={async () => {
                    setBusyPid(proc.pid);
                    try {
                      await onKill(proc.pid);
                    } finally {
                      setBusyPid(null);
                    }
                  }}
                  className={cn(
                    "h-8 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-2 hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]",
                    busyPid === proc.pid ? "opacity-70" : "text-[color:var(--theme-error)]"
                  )}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />Kill
                </Button>
              </div>
            ))}
            {filtered.length === 0 ? <div className="app-surface-dense rounded-xl px-3 py-4 text-xs text-[color:var(--theme-text-secondary)]">No process found.</div> : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type SystemInfoPanelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: SystemInfoSnapshot | null;
  onRefresh: () => Promise<unknown>;
  sessionMeta?: SessionMeta;
};

export function WorkspaceSystemInfoPanelDialog({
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
          <DialogTitle className="w-full text-center text-sm font-semibold tracking-[0.08em]">系统信息</DialogTitle>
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
  isEnglish: boolean;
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
  isEnglish,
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
            isEnglish={isEnglish}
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
