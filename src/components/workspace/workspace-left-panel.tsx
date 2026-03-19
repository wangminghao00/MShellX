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
import { cn } from "@utils/cn";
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
  user: string;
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

function splitBandwidth(rawValue: string) {
  const value = rawValue.trim();
  if (!value) return { amount: "--", unit: "" };
  const match = value.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*)(.*)$/);
  if (!match) return { amount: value, unit: "" };
  return { amount: match[1], unit: match[2].trim() };
}

function SectionDivider() {
  return (
    <div className="px-1">
      <div className="h-px bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]" />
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
  value: number;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_36%,transparent)] bg-transparent px-2 py-1.5">
      <div className="ws-icon-chip">{icon}</div>
      <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full border border-[color:color-mix(in_srgb,var(--theme-border-primary)_56%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)]">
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
}: {
  icon: React.ReactNode;
  rx: string;
  tx: string;
  data: TrendPoint[];
}) {
  const rxBandwidth = splitBandwidth(rx);
  const txBandwidth = splitBandwidth(tx);
  return (
    <div className="space-y-2 rounded-xl border border-[color:color-mix(in_srgb,var(--theme-border-primary)_36%,transparent)] bg-transparent px-2 py-2">
      <div className="flex items-center gap-2">
        <div className="ws-icon-chip">{icon}</div>
        <div className="flex flex-1 items-center gap-2 text-[10px] leading-tight text-[var(--theme-text-tertiary)]">
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <ArrowDown className="h-4 w-4" style={{ color: "var(--ws-chart-rx)" }} />
            <span className="tabular-nums">{rxBandwidth.amount}</span>
            {rxBandwidth.unit ? <span>{rxBandwidth.unit}</span> : null}
          </span>
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <ArrowUp className="h-4 w-4" style={{ color: "var(--ws-chart-tx)" }} />
            <span className="tabular-nums">{txBandwidth.amount}</span>
            {txBandwidth.unit ? <span>{txBandwidth.unit}</span> : null}
          </span>
        </div>
      </div>
      <WorkspaceTrendChart
        data={data}
        yMax={Math.max(...data.map((point) => point.rx), ...data.map((point) => point.tx), 0.1)}
      />
    </div>
  );
}

export function WorkspaceLeftPanel({
  width,
  t,
  selectedNode,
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
        className={cn(
          "ws-left-content relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto",
          density === "regular"
            ? "space-y-2.5 p-3 pb-4"
            : density === "compact"
              ? "space-y-2 p-2.5 pb-3"
              : "space-y-1.5 p-2 pb-2.5"
        )}
      >
        {/* 卡片1：IP 到 交换 */}
        <div className="app-interactive-surface app-surface-card ws-left-edge-card rounded-r-xl p-2.5">
          <div className="flex items-center gap-2 px-1">
            <div className="ws-icon-chip">
              <Network className="h-4 w-4" />
            </div>
            <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.ipLabel")}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={onCopyIp}
              onMouseDown={triggerWorkspaceRipple}
              className="ml-auto h-7 max-w-[72%] min-w-0 justify-end gap-1 px-1"
              title={t("workspace.copyIp")}
            >
              <span className="flex-1 truncate text-right text-xs leading-4 font-normal tabular-nums text-[var(--theme-text-tertiary)]">
                {selectedNode.ip}
              </span>
              {copiedIp ? <Check className="h-4 w-4 shrink-0" /> : <Clipboard className="h-4 w-4 shrink-0" />}
            </Button>
          </div>

          <SectionDivider />

          <div className="mt-2 flex h-10 items-center gap-2 px-1">
            <div className="ws-icon-chip">
              <Server className="h-4 w-4" />
            </div>
            <span className="text-xs leading-4 font-normal text-[var(--theme-text-secondary)]">{t("workspace.systemInfo")}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onShowSystemInfo}
              onMouseDown={triggerWorkspaceRipple}
              className="ml-auto h-7 w-7"
              title={t("workspace.systemInfo")}
            >
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>

          <SectionDivider />

          <div className="space-y-1.5 rounded-lg">
            <div className="flex items-center gap-2 px-1">
              <div className="ws-icon-chip">
                <Clock className="h-4 w-4" />
              </div>
              <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.uptime")}</span>
              <span className="ml-auto text-xs text-[var(--theme-text-tertiary)]">{selectedNode.uptime}</span>
            </div>
            <div className="flex items-center gap-2 px-1">
              <div className="ws-icon-chip">
                <Gauge className="h-4 w-4" />
              </div>
              <span className="text-xs font-normal text-[var(--theme-text-secondary)]">{t("workspace.load")}</span>
              <span className="ml-auto text-xs text-[var(--theme-text-tertiary)]">{selectedNode.load}</span>
            </div>
          </div>

          <SectionDivider />

          <MetricProgress icon={<Cpu className="h-4 w-4" />} label={t("workspace.cpu")} value={selectedNode.cpu} />
          <MetricProgress icon={<Activity className="h-4 w-4" />} label={t("workspace.memory")} value={selectedNode.memory} />
          <MetricProgress icon={<HardDrive className="h-4 w-4" />} label={t("workspace.swap")} value={selectedNode.swap} />
        </div>

        {/* 卡片2：运行进程 */}
        {showProcessList ? (
          <div className="app-interactive-surface app-surface-card ws-left-edge-card rounded-r-xl p-2.5">
            <div className="mb-2 flex h-8 items-center gap-2 pl-0.5 pr-0.5">
              <div className="ws-icon-chip">
                <Activity className="h-4 w-4" />
              </div>
              <span className="text-xs leading-4 font-normal text-[var(--theme-text-secondary)]">{t("workspace.runningProcesses")}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onShowProcessManager}
                onMouseDown={triggerWorkspaceRipple}
                className="ml-auto h-7 w-7"
                title={t("workspace.runningProcesses")}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-1">
              {processes.slice(0, 3).map((proc) => (
                <div
                  key={proc.pid}
                  className="app-interactive-surface grid grid-cols-3 items-center gap-2 rounded-xl border border-transparent px-2 py-1 text-left text-xs hover:border-[color:var(--theme-border-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]"
                >
                  <span className="truncate text-left text-[var(--theme-text-secondary)]">{proc.name}</span>
                  <span className="tabular-nums text-left" style={{ color: "var(--ws-chart-tx)" }}>
                    {proc.cpu}%
                  </span>
                  <span className="tabular-nums text-left" style={{ color: "var(--ws-chart-rx)" }}>
                    {proc.memory}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* 卡片3：WiFi + 主机 */}
        {showNetworkCharts ? (
          <div className="app-interactive-surface app-surface-card ws-left-edge-card rounded-r-xl p-2.5">
            <NetworkTrendRow
              icon={<Wifi className="h-4 w-4" />}
              rx={selectedNode.networkRx}
              tx={selectedNode.networkTx}
              data={networkTrend}
            />
            <SectionDivider />
            <NetworkTrendRow
              icon={<MonitorDown className="h-4 w-4" />}
              rx={hostNetwork.rx}
              tx={hostNetwork.tx}
              data={hostNetworkTrend}
            />
          </div>
        ) : null}

        {/* 卡片4：磁盘 */}
        <div className="app-interactive-surface app-surface-card ws-left-edge-card ws-left-disk-card flex min-h-0 shrink-0 flex-1 flex-col overflow-hidden rounded-r-xl p-2.5">
          <h4 className="mb-2 flex shrink-0 items-center gap-2 text-xs text-[var(--theme-text-secondary)]">
            <div className="ws-icon-chip">
              <HardDrive className="h-4 w-4" />
            </div>
            <span className="font-normal">{t("workspace.diskInfo")}</span>
          </h4>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {disks.map((disk, idx) => (
              <div
                key={idx}
                className="app-interactive-surface flex items-center justify-between rounded-xl border border-transparent px-2 py-1 text-xs hover:border-[color:var(--theme-border-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]"
              >
                <span className="text-[var(--theme-text-secondary)]">{disk.mount}</span>
                <div className="tabular-nums text-[var(--theme-text-tertiary)]">
                  <span className="text-[var(--theme-accent-primary)]">{disk.available}</span> / {disk.total}
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
