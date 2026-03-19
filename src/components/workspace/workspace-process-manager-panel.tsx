"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Cpu, HardDrive, Search, Trash2, Zap } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@components/ui/select";
import type { ProcessInfo } from "@hooks/runtime/use-system-monitor";
import { cn } from "@utils/cn";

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

type SortKey = "cpu" | "memory" | "pid" | "name";
type StatusFilter = "all" | "running" | "sleeping" | "zombie";

type DetailPage = {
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

type ProcessManagerPanelProps = {
  processes: ProcessInfo[];
  detailPage: DetailPage;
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
  onRefresh: () => void;
  onKill: (pid: number) => Promise<boolean>;
  sessionMeta?: {
    nodeName?: string;
    nodeIp?: string;
    sessionId?: string;
  };
};

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Cpu;
  label: string;
  value: string | number;
}) {
  return (
    <div className="app-interactive-surface app-surface-card rounded-[24px] p-3.5 text-sm">
      <div className="mb-2 flex items-center gap-2 text-sm tracking-[0.16em] text-[color:var(--theme-text-secondary)]">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="text-sm font-semibold text-[color:var(--theme-text-primary)]">{value}</div>
    </div>
  );
}

function statusBadgeClass(status: string) {
  const normalized = status.trim().toLowerCase();
  if (normalized === "running") return "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-success)]";
  if (normalized === "sleeping") return "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-warning)]";
  if (normalized === "zombie") return "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_14%,var(--theme-bg-secondary)_86%)] text-[color:var(--theme-error)]";
  return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]";
}

export function WorkspaceProcessManagerPanel({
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
}: ProcessManagerPanelProps) {
  const [queryInput, setQueryInput] = useState(query);
  const [busyPid, setBusyPid] = useState<number | null>(null);
  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil((detailPage?.total ?? 0) / pageSize));

  useEffect(() => {
    setQueryInput(query);
  }, [query]);

  const handleSort = (key: SortKey) => {
    onPageChange(1);
    if (sortKey === key) {
      onSortDirectionChange(sortDirection === "asc" ? "desc" : "asc");
      return;
    }
    onSortKeyChange(key);
    onSortDirectionChange(key === "name" || key === "pid" ? "asc" : "desc");
  };

  const renderSortHint = (key: SortKey) => {
    if (sortKey !== key) return null;
    return <span className="ml-1 text-[10px] text-[color:var(--theme-text-secondary)]">{sortDirection === "asc" ? "↑" : "↓"}</span>;
  };

  const handleKill = useCallback(
    async (pid: number) => {
      setBusyPid(pid);
      try {
        await onKill(pid);
      } finally {
        setBusyPid(null);
      }
    },
    [onKill],
  );

  return (
    <div className="flex h-full flex-col gap-4">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="shrink-0 grid gap-3 md:grid-cols-2 xl:grid-cols-3"
      >
        <StatCard icon={Zap} label="活跃进程" value={detailPage?.stats.running ?? 0} />
        <StatCard icon={Cpu} label="平均 CPU" value={`${(detailPage?.stats.avgCpu ?? 0).toFixed(1)}%`} />
        <StatCard icon={HardDrive} label="内存占用" value={formatBytes(detailPage?.stats.totalMemory ?? 0)} />
      </motion.div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="flex items-center gap-3">
          <label className="relative block flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[color:var(--theme-text-secondary)]" />
            <Input
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  onPageChange(1);
                  onQueryChange(queryInput.trim());
                }
              }}
              className="h-10 rounded-xl border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] pl-9 text-xs"
              placeholder="搜索进程名称 / PID（回车执行）"
            />
          </label>

          <div className="w-[88px] shrink-0">
            <Select value={statusFilter as StatusFilter} onValueChange={(value) => {
              onPageChange(1);
              onStatusFilterChange(value);
            }}>
              <SelectTrigger className="h-10 w-full border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-xs">
                <SelectValue placeholder="状态筛选" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="running">运行中</SelectItem>
                <SelectItem value="sleeping">休眠</SelectItem>
                <SelectItem value="zombie">僵尸</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            className="h-10 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 text-[color:var(--theme-text-secondary)]"
          >
            刷新
          </Button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-[color:var(--theme-text-primary)]">进程列表</div>
            <div className="text-[11px] text-[color:var(--theme-text-secondary)]">
              第 {page} / {totalPages} 页
            </div>
          </div>

          <div className="mb-2 hidden grid-cols-[0.6fr_1.4fr_0.7fr_0.8fr_0.9fr_0.4fr] gap-3 px-1.5 text-[11px] tracking-[0.14em] text-[color:var(--theme-text-secondary)] md:grid">
            <button type="button" onClick={() => handleSort("pid")} className="inline-flex items-center justify-center">
              PID{renderSortHint("pid")}
            </button>
            <button type="button" onClick={() => handleSort("name")} className="inline-flex items-center justify-center">
              进程{renderSortHint("name")}
            </button>
            <button type="button" onClick={() => handleSort("cpu")} className="inline-flex items-center justify-center">
              CPU{renderSortHint("cpu")}
            </button>
            <button type="button" onClick={() => handleSort("memory")} className="inline-flex items-center justify-center">
              内存{renderSortHint("memory")}
            </button>
            <span className="text-center">端口</span>
            <span className="text-center">操作</span>
          </div>

          {processes.length > 0 ? (
            processes.map((processItem) => (
              <motion.div
                key={`${processItem.pid}-${processItem.name}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="app-interactive-surface app-surface-card grid grid-cols-[0.6fr_1.4fr_0.7fr_0.8fr_0.9fr_0.4fr] items-center gap-3 rounded-2xl px-3.5 py-3 text-xs"
              >
                <div className="text-center font-medium text-[color:var(--theme-text-secondary)]">{processItem.pid}</div>
                <div className="min-w-0 text-center">
                  <div className="flex items-center justify-center gap-2">
                    <div className="truncate font-medium text-[color:var(--theme-text-primary)]">{processItem.name}</div>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10px] tracking-[0.08em]", statusBadgeClass(processItem.status))}>
                      {processItem.status || "unknown"}
                    </span>
                  </div>
                </div>
                <div className="text-center">{processItem.cpuUsage.toFixed(1)}%</div>
                <div className="text-center">{formatBytes(processItem.memory)}</div>
                <div className="text-center text-[color:var(--theme-text-secondary)]">
                  {processItem.ports.length > 0 ? processItem.ports.join(", ") : "-"}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyPid === processItem.pid}
                  onClick={() => void handleKill(processItem.pid)}
                  className={cn("h-8 px-2.5", busyPid === processItem.pid ? "opacity-70" : "text-[color:var(--theme-error)] hover:text-[color:var(--theme-error)]")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </motion.div>
            ))
          ) : (
            <div className="app-surface-dense rounded-2xl border-dashed px-4 py-8 text-center text-xs text-[color:var(--theme-text-secondary)]">
              未找到匹配的进程，请调整搜索词或筛选条件。
            </div>
          )}

          <div className="flex items-center justify-between">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onPageChange(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="h-9 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 text-[color:var(--theme-text-secondary)]"
            >
              上一页
            </Button>
            <div className="text-[11px] text-[color:var(--theme-text-secondary)]">
              共 {detailPage?.total ?? 0} 条
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages}
              className="h-9 rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 text-[color:var(--theme-text-secondary)]"
            >
              下一页
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
