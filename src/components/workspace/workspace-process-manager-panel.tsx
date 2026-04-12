"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Copy, Cpu, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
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
type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

type DetailPage = {
  total: number;
  pageSize?: number;
  stats: {
    running: number;
    sleeping: number;
    zombie: number;
    cpuHot: number;
    memoryHeavy: number;
    avgCpu: number;
    totalMemory: number;
  } | null;
} | null;

type ProcessManagerPanelProps = {
  t: TranslateFn;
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
};

type ProcessRow = ProcessInfo & {
  displayName: string;
};

type ProcessRowContextMenu = {
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  process: ProcessRow;
} | null;

function statusBadgeClass(status: string) {
  const normalized = status.trim().toLowerCase();
  if (normalized === "running") {
    return "border-[color:color-mix(in_srgb,var(--theme-success)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_12%,transparent)] text-[color:var(--theme-success)]";
  }
  if (normalized === "sleeping") {
    return "border-[color:color-mix(in_srgb,var(--theme-warning)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_12%,transparent)] text-[color:var(--theme-warning)]";
  }
  if (normalized === "zombie") {
    return "border-[color:color-mix(in_srgb,var(--theme-error)_36%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_12%,transparent)] text-[color:var(--theme-error)]";
  }
  return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] text-[color:var(--theme-text-secondary)]";
}

function compactMetric(label: string, value: string) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_68%,transparent)] px-3 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
      <span>{label}</span>
      <span className="font-medium text-[color:var(--theme-text-primary)]">{value}</span>
    </div>
  );
}

function resolvePrimaryProcessName(process: ProcessInfo, t: TranslateFn) {
  const name = process.name.trim();
  if (name) return name;

  const command = process.command.trim();
  if (command) {
    return command.split(/\s+/)[0] ?? command;
  }

  return t("workspace.processWithPid", { pid: process.pid });
}

function resolveProcessStatusLabel(status: string, t: TranslateFn) {
  const normalized = status.trim().toLowerCase();
  if (normalized === "running") {
    return t("workspace.statusRunning");
  }
  if (normalized === "sleeping") {
    return t("workspace.statusSleeping");
  }
  if (normalized === "zombie") {
    return t("workspace.statusZombie");
  }
  return status.trim() || t("workspace.statusUnknown");
}

export function WorkspaceProcessManagerPanel({
  t,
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
  const [contextMenu, setContextMenu] = useState<ProcessRowContextMenu>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const pageSize = detailPage?.pageSize ?? 20;
  const totalPages = Math.max(1, Math.ceil((detailPage?.total ?? 0) / pageSize));
  const activeContextPid = contextMenu?.process.pid ?? null;

  useEffect(() => {
    setQueryInput(query);
  }, [query]);

  useEffect(() => {
    const trimmed = queryInput.trim();
    if (trimmed === query.trim()) {
      return;
    }
    const timer = window.setTimeout(() => {
      onQueryChange(trimmed);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [onQueryChange, query, queryInput]);

  useEffect(() => {
    if (!contextMenu) return;

    const closeMenu = () => setContextMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setContextMenu(null);
      }
    };

    window.addEventListener("blur", closeMenu);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("blur", closeMenu);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [contextMenu]);

  useLayoutEffect(() => {
    if (!contextMenu || !contextMenuRef.current || !panelRef.current) {
      return;
    }

    const rect = contextMenuRef.current.getBoundingClientRect();
    const containerWidth = panelRef.current.clientWidth;
    const containerHeight = panelRef.current.clientHeight;
    const margin = 12;
    const rightPreferred = contextMenu.anchorX + 6;
    const leftFallback = contextMenu.anchorX - rect.width - 6;
    const bottomPreferred = contextMenu.anchorY + 6;
    const topFallback = contextMenu.anchorY - rect.height - 6;

    const nextX =
      rightPreferred + rect.width + margin <= containerWidth
        ? rightPreferred
        : leftFallback >= margin
          ? leftFallback
          : Math.max(
              margin,
              Math.min(rightPreferred, containerWidth - rect.width - margin),
            );

    const nextY =
      bottomPreferred + rect.height + margin <= containerHeight
        ? bottomPreferred
        : topFallback >= margin
          ? topFallback
          : Math.max(
              margin,
              Math.min(bottomPreferred, containerHeight - rect.height - margin),
            );

    if (nextX !== contextMenu.x || nextY !== contextMenu.y) {
      setContextMenu((prev) =>
        prev
          ? {
              ...prev,
              x: nextX,
              y: nextY,
            }
          : prev,
      );
    }
  }, [contextMenu]);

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
    return (
      <span className="ml-1 text-[10px] text-[color:var(--theme-text-secondary)]">
        {sortDirection === "asc" ? "↑" : "↓"}
      </span>
    );
  };

  const applyQuickFilter = useCallback(
    (value: string) => {
      const next = value.trim();
      setQueryInput(next);
      onPageChange(1);
      onQueryChange(next);
    },
    [onPageChange, onQueryChange],
  );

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

  const rows = useMemo<ProcessRow[]>(
    () =>
      processes.map((process) => ({
        ...process,
        displayName: resolvePrimaryProcessName(process, t),
      })),
    [processes, t],
  );

  useEffect(() => {
    if (!contextMenu) {
      return;
    }
    if (rows.some((row) => row.pid === contextMenu.process.pid)) {
      return;
    }
    setContextMenu(null);
  }, [contextMenu, rows]);

  const statusOptions: Array<{ value: StatusFilter; label: string }> = [
    { value: "all", label: t("workspace.statusAll") },
    { value: "running", label: t("workspace.statusRunning") },
    { value: "sleeping", label: t("workspace.statusSleeping") },
    { value: "zombie", label: t("workspace.statusZombie") },
  ];

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-[color:var(--theme-border-primary)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[color:var(--theme-text-secondary)]" />
            <Input
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder={t("workspace.searchProcessFull")}
              className="h-9 pl-9 text-xs"
            />
          </label>

          <div className="w-[8.5rem] shrink-0">
            <Select
              value={statusFilter as StatusFilter}
              onValueChange={(value) => {
                onPageChange(1);
                onStatusFilterChange(value);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder={t("workspace.statusFilter")} />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            className="h-9 rounded-lg px-3 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("workspace.refresh")}
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {compactMetric(t("workspace.totalLabel"), `${detailPage?.total ?? 0}`)}
          {compactMetric(t("workspace.statusRunning"), `${detailPage?.stats?.running ?? 0}`)}
          {compactMetric(t("workspace.statusSleeping"), `${detailPage?.stats?.sleeping ?? 0}`)}
          {compactMetric(t("workspace.avgCpu"), `${(detailPage?.stats?.avgCpu ?? 0).toFixed(1)}%`)}
          {compactMetric(t("workspace.memoryUsageTotal"), formatBytes(detailPage?.stats?.totalMemory ?? 0))}
        </div>
      </div>

      <div
        ref={panelRef}
        className="relative mt-3 min-h-0 flex-1 overflow-hidden rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_52%,transparent)]"
      >
        <div className="grid grid-cols-[minmax(0,3.3fr)_88px_92px_110px_38px] items-center gap-3 border-b border-[color:var(--theme-border-primary)] px-4 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
          <button type="button" onClick={() => handleSort("name")} className="text-left">
            {t("workspace.processColumn")}{renderSortHint("name")}
          </button>
          <button type="button" onClick={() => handleSort("pid")} className="text-left">
            {t("workspace.pidColumn")}{renderSortHint("pid")}
          </button>
          <button type="button" onClick={() => handleSort("cpu")} className="text-left">
            {t("workspace.cpuShort")}{renderSortHint("cpu")}
          </button>
          <button type="button" onClick={() => handleSort("memory")} className="text-left">
            {t("workspace.memory")}{renderSortHint("memory")}
          </button>
          <span className="w-full text-center">{t("workspace.portsColumn")}</span>
        </div>

        <div className="min-h-0 overflow-auto">
          {rows.length > 0 ? (
            rows.map((process) => (
              <div
                key={`${process.pid}-${process.displayName}`}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const panelRect = panelRef.current?.getBoundingClientRect();
                  const localX = panelRect ? event.clientX - panelRect.left : event.clientX;
                  const localY = panelRect ? event.clientY - panelRect.top : event.clientY;
                  setContextMenu({
                    x: localX,
                    y: localY,
                    anchorX: localX,
                    anchorY: localY,
                    process,
                  });
                }}
                aria-selected={activeContextPid === process.pid}
                className={cn(
                  "grid select-none grid-cols-[minmax(0,3.3fr)_88px_92px_110px_38px] items-center gap-3 border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] px-4 py-2.5 text-xs transition-colors",
                  activeContextPid === process.pid
                    ? "bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_14%,var(--theme-bg-secondary))]"
                    : contextMenu
                      ? "hover:bg-transparent"
                      : "hover:bg-[color:var(--theme-bg-hover)]",
                )}
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyQuickFilter(process.displayName)}
                      className="truncate text-left font-medium text-[color:var(--theme-text-primary)] hover:text-[color:var(--theme-accent-primary)]"
                      title={t("workspace.filterByProcessName")}
                    >
                      {process.displayName}
                    </button>
                    <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium", statusBadgeClass(process.status))}>
                      {resolveProcessStatusLabel(process.status, t)}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-[color:var(--theme-text-secondary)]">
                    {process.command || process.displayName}
                  </div>
                </div>

                <div className="font-medium tabular-nums text-[color:var(--theme-text-secondary)]">
                  {process.pid}
                </div>

                <div className="inline-flex items-center gap-1 tabular-nums text-[color:var(--theme-text-primary)]">
                  <Cpu className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" />
                  {process.cpuUsage.toFixed(1)}%
                </div>

                <div className="text-[color:var(--theme-text-primary)] tabular-nums">
                  {formatBytes(process.memory)}
                </div>

                <div className="flex w-full justify-center">
                  {process.ports.length > 0 ? (
                    <div className="flex flex-wrap justify-center gap-1">
                      {process.ports.slice(0, 4).map((port) => (
                        <button
                          type="button"
                          key={`${process.pid}-${port}`}
                          onClick={() => applyQuickFilter(String(port))}
                          className="rounded-full border border-[color:color-mix(in_srgb,var(--theme-info)_32%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-info)_10%,transparent)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--theme-info)]"
                          title={t("workspace.filterByPort")}
                        >
                          {port}
                        </button>
                      ))}
                      {process.ports.length > 4 ? (
                        <span className="rounded-full border border-[color:var(--theme-border-primary)] px-2 py-0.5 text-[10px] text-[color:var(--theme-text-secondary)]">
                          +{process.ports.length - 4}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-center text-[color:var(--theme-text-secondary)]">-</span>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="px-4 py-10 text-center text-sm text-[color:var(--theme-text-secondary)]">
              {t("workspace.noProcessFound")}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[color:var(--theme-border-primary)] px-4 py-2 text-[11px] text-[color:var(--theme-text-secondary)]">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            className="h-8 rounded-lg border border-[color:var(--theme-border-primary)] px-3"
          >
            {t("workspace.previousPage")}
          </Button>
          <span>{t("workspace.pageIndicator", { current: page, total: totalPages })}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            disabled={page >= totalPages}
            className="h-8 rounded-lg border border-[color:var(--theme-border-primary)] px-3"
          >
            {t("workspace.nextPage")}
          </Button>
        </div>

        {contextMenu ? (
          <>
            <div
              className="absolute inset-0 z-[175] bg-transparent"
              onMouseDown={() => setContextMenu(null)}
              onContextMenu={(event) => {
                event.preventDefault();
                setContextMenu(null);
              }}
            />
            <div
              ref={contextMenuRef}
              className="absolute z-[180] min-w-40 select-none rounded-xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,var(--theme-bg-secondary)_8%)] p-1.5 shadow-[var(--app-panel-shadow)]"
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onMouseDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-bg-hover)]"
                onClick={() => {
                  void navigator.clipboard.writeText(String(contextMenu.process.pid)).catch(() => undefined);
                  setContextMenu(null);
                }}
              >
                <Copy className="h-3.5 w-3.5 text-[color:var(--theme-text-secondary)]" />
                <span>{t("workspace.copyPid")}</span>
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-[color:var(--theme-error)] hover:bg-[color:color-mix(in_srgb,var(--theme-error)_12%,transparent)]"
                onClick={() => {
                  void handleKill(contextMenu.process.pid);
                  setContextMenu(null);
                }}
                disabled={busyPid === contextMenu.process.pid}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("workspace.killProcess")}</span>
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
