"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Clipboard,
  Clock,
  Cpu,
  ExternalLink,
  Gauge,
  HardDrive,
  MonitorDown,
  Network,
  Server,
  Wifi,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTransition } from "@hooks/app/use-animation-config";
import { Button } from "@components/ui/button";
import { WorkspaceTrendChart } from "./workspace-trend-chart";
import { triggerWorkspaceRipple } from "./workspace-ripple";

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

type TrendPoint = {
  time: string | number;
  rx: number;
  tx: number;
};

type ProcessInfo = {
  pid: number;
  name: string;
  cpu: number;
  memory: string;
};

type DiskInfo = {
  mount: string;
  total: string;
  available: string;
};

type SelectedNode = {
  ip: string;
  cpu: number;
  memory: number;
  swap: number;
  uptime: string;
  load: string;
  networkRx: string;
  networkTx: string;
};

type WorkspaceLeftPanelProps = {
  width: number;
  t: TranslateFn;
  selectedNode: SelectedNode;
  hasRemoteSummary: boolean;
  hostNetwork: {
    rx: string;
    tx: string;
  };
  networkTrend: TrendPoint[];
  hostNetworkTrend: TrendPoint[];
  disks: DiskInfo[];
  processes: ProcessInfo[];
  showNetworkCharts?: boolean;
  showProcessList?: boolean;
  copiedIp: boolean;
  onCopyIp: () => void;
  onShowSystemInfo: () => void;
  onShowProcessManager: () => void;
};

const PROCESS_PREVIEW_LIMIT = 3;

function splitBandwidth(rawValue: string) {
  const value = rawValue.trim();
  if (!value) return { amount: "--", unit: "" };
  const match = value.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*)(.*)$/);
  if (!match) return { amount: value, unit: "" };
  return { amount: match[1], unit: match[2].trim() };
}

function SectionDivider() {
  return (
    <div className="mx-3">
      <div className="h-px bg-[color:color-mix(in_srgb,var(--theme-border-primary)_55%,transparent)]" />
    </div>
  );
}

function MetricProgress({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | null;
}) {
  if (value === null) {
    return (
      <div className="flex items-center gap-2 px-3 py-1">
        <div className="ws-icon-chip">{icon}</div>
        <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{label}</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)]" />
        <span className="min-w-[36px] text-right text-xs font-normal text-[var(--theme-text-tertiary)]">
          --
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 px-3 py-1">
      <div className="ws-icon-chip">{icon}</div>
      <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--theme-accent-primary)] to-[var(--theme-accent-secondary)] transition-all duration-300"
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="min-w-[36px] text-right text-xs font-normal tabular-nums text-[var(--theme-accent-primary)]">
        {value}%
      </span>
    </div>
  );
}

function NetworkTrendRow({
  icon,
  rx,
  tx,
  data,
  emptyLabel,
}: {
  icon: React.ReactNode;
  rx: string;
  tx: string;
  data: TrendPoint[];
  emptyLabel?: string;
}) {
  const rxBandwidth = splitBandwidth(rx);
  const txBandwidth = splitBandwidth(tx);
  const hasChartData = data.length > 0;
  return (
    <div className="space-y-1.5 px-3 py-2">
      <div className="flex items-center gap-2">
        <div className="ws-icon-chip">{icon}</div>
        <div className="flex flex-1 items-center gap-3 text-[10px] leading-tight text-[var(--theme-text-tertiary)]">
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <ArrowDown className="h-3.5 w-3.5" style={{ color: "var(--ws-chart-rx)" }} />
            <span className="tabular-nums">{rxBandwidth.amount}</span>
            {rxBandwidth.unit ? <span>{rxBandwidth.unit}</span> : null}
          </span>
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <ArrowUp className="h-3.5 w-3.5" style={{ color: "var(--ws-chart-tx)" }} />
            <span className="tabular-nums">{txBandwidth.amount}</span>
            {txBandwidth.unit ? <span>{txBandwidth.unit}</span> : null}
          </span>
        </div>
      </div>
      {hasChartData ? (
        <WorkspaceTrendChart
          data={data}
          yMax={Math.max(...data.map((point) => point.rx), ...data.map((point) => point.tx), 0.1)}
        />
      ) : (
        <div className="rounded-lg border border-dashed border-[color:color-mix(in_srgb,var(--theme-border-primary)_55%,transparent)] px-2.5 py-2 text-[10px] text-[var(--theme-text-tertiary)]">
          {emptyLabel ?? "--"}
        </div>
      )}
    </div>
  );
}

export function WorkspaceLeftPanel({
  width,
  t,
  selectedNode,
  hasRemoteSummary,
  hostNetwork,
  networkTrend,
  hostNetworkTrend,
  disks,
  processes,
  showNetworkCharts = true,
  showProcessList = true,
  copiedIp,
  onCopyIp,
  onShowSystemInfo,
  onShowProcessManager,
}: WorkspaceLeftPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [density, setDensity] = useState<"regular" | "compact" | "tight">("regular");
  const transition = useTransition();

  useEffect(() => {
    const resolveDensity = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const panelHeight = panel.clientHeight;
      const panelWidth = panel.clientWidth || width;
      const nextDensity =
        panelHeight < 760 || panelWidth < 220
          ? "tight"
          : panelHeight < 920 || panelWidth < 260
            ? "compact"
            : "regular";
      setDensity((prev) => (prev === nextDensity ? prev : nextDensity));
    };

    const observer = new ResizeObserver(resolveDensity);
    if (panelRef.current) observer.observe(panelRef.current);
    resolveDensity();
    return () => observer.disconnect();
  }, [width]);

  return (
    <div
      ref={panelRef}
      data-density={density}
      className="ws-left-panel relative flex min-h-0 shrink-0 flex-col overflow-hidden border-r border-[color:var(--theme-border-primary)] bg-transparent"
      style={{ width: `${width}px` }}
    >
      <div className="absolute left-0 right-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--theme-accent-primary)]/10 to-transparent" />
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={transition}
        className="ws-left-content relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        {/* 统一卡片：所有监控区块在一个容器内，分隔线区隔 */}
        <div className="app-surface-card ws-left-edge-card rounded-xl overflow-hidden flex-1">

          {/* IP */}
          <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
            <div className="ws-icon-chip"><Network className="h-4 w-4" /></div>
            <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.ipLabel")}</span>
            <Button
              variant="ghost" size="sm" onClick={onCopyIp} onMouseDown={triggerWorkspaceRipple}
              className="ml-auto h-7 max-w-[72%] min-w-0 justify-end gap-1 px-1"
              title={t("workspace.copyIp")}
            >
              <span className="flex-1 truncate text-right text-xs leading-4 font-normal tabular-nums text-[var(--theme-text-tertiary)]">
                {selectedNode.ip}
              </span>
              {copiedIp ? <Check className="h-4 w-4 shrink-0" /> : <Clipboard className="h-4 w-4 shrink-0" />}
            </Button>
          </div>

          {/* 系统信息入口 */}
          <div className="flex items-center gap-2 px-3 pb-1">
            <div className="ws-icon-chip"><Server className="h-4 w-4" /></div>
            <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.systemInfo")}</span>
            <Button variant="ghost" size="icon-sm" onClick={onShowSystemInfo} onMouseDown={triggerWorkspaceRipple}
              className="ml-auto h-7 w-7" title={t("workspace.systemInfo")}>
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>

          {/* Uptime + Load */}
          <div className="flex items-center gap-2 px-3 pb-1">
            <div className="ws-icon-chip"><Clock className="h-4 w-4" /></div>
            <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.uptime")}</span>
            <span className="ml-auto text-xs tabular-nums text-[var(--theme-text-tertiary)]">{selectedNode.uptime}</span>
          </div>
          <div className="flex items-center gap-2 px-3 pb-2">
            <div className="ws-icon-chip"><Gauge className="h-4 w-4" /></div>
            <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.load")}</span>
            <span className="ml-auto text-xs tabular-nums text-[var(--theme-text-tertiary)]">{selectedNode.load}</span>
          </div>

          {!hasRemoteSummary ? (
            <div className="mx-3 mb-2 rounded-lg border border-dashed border-[color:color-mix(in_srgb,var(--theme-border-primary)_55%,transparent)] px-2.5 py-2 text-[11px] text-[var(--theme-text-tertiary)]">
              {t("ui.noData")}
            </div>
          ) : null}

          <SectionDivider />

          {/* CPU / Memory / Swap */}
          <div className="py-1.5">
            <MetricProgress icon={<Cpu className="h-4 w-4" />} label={t("workspace.cpu")} value={hasRemoteSummary ? selectedNode.cpu : null} />
            <MetricProgress icon={<Activity className="h-4 w-4" />} label={t("workspace.memory")} value={hasRemoteSummary ? selectedNode.memory : null} />
            <MetricProgress icon={<HardDrive className="h-4 w-4" />} label={t("workspace.swap")} value={hasRemoteSummary ? selectedNode.swap : null} />
          </div>

          {/* 进程列表 */}
          {showProcessList ? (
            <>
              <SectionDivider />
              <div className="flex items-center gap-2 px-3 pt-2 pb-1">
                <div className="ws-icon-chip"><Activity className="h-4 w-4" /></div>
                <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.runningProcesses")}</span>
                <Button variant="ghost" size="icon-sm" onClick={onShowProcessManager} onMouseDown={triggerWorkspaceRipple}
                  className="ml-auto h-7 w-7" title={t("workspace.runningProcesses")}>
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
              <div className="px-3 pb-2 space-y-0.5">
                {hasRemoteSummary && processes.length > 0 ? (
                  processes.slice(0, PROCESS_PREVIEW_LIMIT).map((proc) => (
                    <div
                      key={proc.pid}
                      title={proc.name}
                      className="grid grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1.5 py-1 text-xs"
                    >
                      <span className="min-w-0 truncate text-left text-[var(--theme-text-secondary)]">
                        {proc.name}
                      </span>
                      <span className="truncate text-right tabular-nums text-[10px] text-[var(--ws-chart-rx)]">
                        {proc.memory}
                      </span>
                      <span className="truncate text-right tabular-nums text-[10px] text-[var(--ws-chart-tx)]">
                        {proc.cpu}%
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="py-2 text-xs text-[var(--theme-text-tertiary)]">
                    {hasRemoteSummary ? t("workspace.noProcessFound") : t("ui.noData")}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {/* 网络流量图 */}
          {showNetworkCharts ? (
            <>
              <SectionDivider />
              <NetworkTrendRow
                icon={<Wifi className="h-4 w-4" />}
                rx={selectedNode.networkRx}
                tx={selectedNode.networkTx}
                data={hasRemoteSummary ? networkTrend : []}
                emptyLabel={t("ui.noData")}
              />
              <SectionDivider />
              <NetworkTrendRow
                icon={<MonitorDown className="h-4 w-4" />}
                rx={hostNetwork.rx}
                tx={hostNetwork.tx}
                data={hostNetworkTrend}
                emptyLabel={t("ui.noData")}
              />
            </>
          ) : null}

          {/* 磁盘 */}
          <SectionDivider />
          <div className="px-3 pt-2 pb-2.5">
            <div className="mb-1.5 flex items-center gap-2">
              <div className="ws-icon-chip"><HardDrive className="h-4 w-4" /></div>
              <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.diskInfo")}</span>
            </div>
            <div className="space-y-0.5">
              {disks.map((disk, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg px-1 py-1 text-xs transition-colors hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_60%,transparent)]"
                >
                  <span className="text-[var(--theme-text-secondary)]">{disk.mount}</span>
                  <div className="tabular-nums text-[var(--theme-text-tertiary)]">
                    <span className="text-[var(--theme-accent-primary)]">{disk.available}</span>
                    <span className="opacity-40"> / </span>
                    {disk.total}
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </motion.div>
    </div>
  );
}
