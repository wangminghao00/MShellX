"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Cpu, HardDrive, Network, Server, Zap } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import type { SystemInfoSnapshot } from "@hooks/runtime/use-system-monitor";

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

function formatUptime(
  seconds: number,
  formatter: (days: number, hours: number, minutes: number) => string,
) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return formatter(days, hours, minutes);
}

function percent(used: number, total: number) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.round((used / total) * 100);
}

type SystemInfoPanelProps = {
  snapshot: SystemInfoSnapshot | null;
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
  accent,
}: {
  icon: typeof Cpu;
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="app-surface-dense rounded-md px-2.5 py-1.5">
      <div className="flex items-center gap-2 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
        <Icon className="h-3.5 w-3.5" style={accent ? { color: accent } : undefined} />
        {label}
      </div>
      <div className="mt-0.5 text-base font-semibold text-[color:var(--theme-text-primary)]">{value}</div>
    </div>
  );
}

function KVRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="app-surface-dense grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1 text-xs">
      <span className="truncate text-[color:var(--theme-text-secondary)]">{label}</span>
      <span className="truncate text-right tabular-nums text-[color:var(--theme-text-primary)]">{value}</span>
    </div>
  );
}

export function WorkspaceSystemInfoPanel({ snapshot }: SystemInfoPanelProps) {
  const { t } = useI18n();
  const diskRows = snapshot?.disks ?? [];
  const networkRows = snapshot?.network ?? [];
  const previousIoRef = useRef<{ at: number; values: Record<string, { read: number; write: number }> } | null>(null);
  const [ioRates, setIoRates] = useState<Record<string, { readPerSec: number; writePerSec: number }>>({});

  const data = useMemo(() => {
    const diskTotal = (snapshot?.disks ?? []).reduce((sum, disk) => sum + disk.total, 0);
    const diskAvailable = (snapshot?.disks ?? []).reduce((sum, disk) => sum + disk.available, 0);
    const netTotal = (snapshot?.network ?? []).reduce(
      (acc, item) => {
        acc.rx += item.received;
        acc.tx += item.transmitted;
        acc.rxPkts += item.packetsReceived;
        acc.txPkts += item.packetsTransmitted;
        return acc;
      },
      { rx: 0, tx: 0, rxPkts: 0, txPkts: 0 }
    );

    const memoryTotal = snapshot?.memory.total ?? 0;
    const memoryUsed = snapshot?.memory.used ?? 0;
    const memoryAvailable = snapshot?.memory.available ?? Math.max(0, memoryTotal - memoryUsed);
    const swapTotal = snapshot?.memory.swapTotal ?? 0;
    const swapUsed = snapshot?.memory.swapUsed ?? 0;

    return {
      cpuUsage: Math.round(snapshot?.cpu.usage ?? 0),
      cpuCores: snapshot?.cpu.cores ?? [],
      cpuFreq: snapshot?.cpu.frequency ?? 0,
      memoryUsage: percent(memoryUsed, memoryTotal),
      memoryUsed,
      memoryTotal,
      memoryAvailable,
      swapUsage: percent(swapUsed, swapTotal),
      swapUsed,
      swapTotal,
      diskUsage: percent(diskTotal - diskAvailable, diskTotal),
      diskUsed: Math.max(0, diskTotal - diskAvailable),
      diskTotal,
      netRx: netTotal.rx,
      netTx: netTotal.tx,
      netRxPkts: netTotal.rxPkts,
      netTxPkts: netTotal.txPkts,
      hostname: snapshot?.hostname ?? "-",
      osName: snapshot?.osName ?? "-",
      kernel: snapshot?.kernelVersion ?? "-",
      arch: snapshot?.architecture ?? "-",
      uptime: formatUptime(snapshot?.uptime ?? 0, (days, hours, minutes) =>
        t("workspace.uptimeCompact", { days, hours, minutes }),
      ),
      load: snapshot?.loadAverage ?? "0.00, 0.00, 0.00",
      diskCount: snapshot?.disks.length ?? 0,
      netCount: snapshot?.network.length ?? 0,
      diskIo: snapshot?.diskIo ?? [],
    };
  }, [snapshot, t]);

  useEffect(() => {
    const now = snapshot?.uptime ?? 0;
    const current = (snapshot?.diskIo ?? []).reduce<Record<string, { read: number; write: number }>>((acc, item) => {
      acc[item.device] = { read: item.readBytes, write: item.writeBytes };
      return acc;
    }, {});

    const rates: Record<string, { readPerSec: number; writePerSec: number }> = {};

    const previous = previousIoRef.current;
    if (previous) {
      const elapsed = Math.max(1, now - previous.at);
      for (const [device, value] of Object.entries(current)) {
        const prior = previous.values[device];
        if (!prior) {
          rates[device] = { readPerSec: 0, writePerSec: 0 };
          continue;
        }
        rates[device] = {
          readPerSec: Math.max(0, value.read - prior.read) / elapsed,
          writePerSec: Math.max(0, value.write - prior.write) / elapsed,
        };
      }
    }

    previousIoRef.current = { at: now, values: current };
    const timer = window.setTimeout(() => {
      setIoRates(rates);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [snapshot?.diskIo, snapshot?.uptime]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <section className="app-surface-card-strong rounded-xl p-2.5 transition-[opacity,transform] duration-150">
        <div className="grid gap-1.5 sm:grid-cols-2 xl:[grid-template-columns:repeat(2,minmax(0,1fr))_minmax(0,1.35fr)_repeat(5,minmax(0,1fr))]">
          <StatCard icon={Cpu} label={t("workspace.cpuShort")} value={`${data.cpuUsage}%`} accent="var(--theme-accent-primary)" />
          <StatCard icon={Cpu} label={t("workspace.coresShort")} value={`${data.cpuCores.length}`} accent="var(--theme-accent-secondary)" />
          <StatCard icon={Cpu} label={t("workspace.freqShort")} value={t("workspace.frequencyValue", { value: (data.cpuFreq / 1000).toFixed(2) })} accent="var(--theme-info)" />
          <StatCard icon={Activity} label={t("workspace.memory")} value={`${data.memoryUsage}%`} accent="var(--theme-info)" />
          <StatCard icon={Zap} label={t("workspace.swap")} value={`${data.swapUsage}%`} accent="var(--theme-warning)" />
          <StatCard icon={HardDrive} label={t("workspace.diskShort")} value={`${data.diskUsage}%`} accent="var(--theme-accent-secondary)" />
          <StatCard icon={Network} label={t("workspace.rxShort")} value={formatBytes(data.netRx)} accent="var(--theme-success)" />
          <StatCard icon={Network} label={t("workspace.txShort")} value={formatBytes(data.netTx)} accent="var(--theme-accent-primary)" />
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5 transition-[opacity,transform] duration-150">
        <div className="app-surface-card flex flex-col gap-1.5 rounded-xl p-2">
          <div className="inline-flex items-center gap-2 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
            <Server className="h-3.5 w-3.5" />
            {t("workspace.hostProfile")}
          </div>

          <div className="space-y-2">
            <div className="space-y-1.5">
              <KVRow label={t("workspace.hostNameLabel")} value={data.hostname} />
              <KVRow label={t("workspace.osLabel")} value={data.osName} />
              <KVRow label={t("workspace.kernelLabel")} value={data.kernel} />
              <KVRow label={t("workspace.archLabel")} value={data.arch} />
              <KVRow label={t("workspace.uptime")} value={data.uptime} />
              <KVRow label={t("workspace.loadAverage")} value={data.load} />
            </div>

            <div className="space-y-1.5">
              <KVRow label={t("workspace.memoryUsedLabel")} value={`${formatBytes(data.memoryUsed)} / ${formatBytes(data.memoryTotal)}`} />
              <KVRow label={t("workspace.memoryFreeLabel")} value={formatBytes(data.memoryAvailable)} />
              <KVRow label={t("workspace.swapUsedLabel")} value={`${formatBytes(data.swapUsed)} / ${formatBytes(data.swapTotal)}`} />
              <KVRow label={t("workspace.diskUsedLabel")} value={`${formatBytes(data.diskUsed)} / ${formatBytes(data.diskTotal)}`} />
              <KVRow label={t("workspace.interfacesLabel")} value={`${data.netCount}`} />
              <KVRow label={t("workspace.disksLabel")} value={`${data.diskCount}`} />
            </div>
          </div>

          <div className="app-surface-dense rounded-lg p-1">
            <div className="mb-1.5 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">{t("workspace.cpuCoreMatrix")}</div>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-4">
              {data.cpuCores.slice(0, 12).map((usage, idx) => (
                <div key={`core-${idx}`} className="app-surface-dense rounded-md px-2 py-1 text-[11px]">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[color:var(--theme-text-secondary)]">{t("workspace.coreIndex", { index: idx })}</span>
                    <span className="text-[color:var(--theme-text-primary)]">{usage.toFixed(0)}%</span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)]">
                    <div className="h-full bg-gradient-to-r from-[var(--theme-accent-primary)] to-[var(--theme-accent-secondary)]" style={{ width: `${Math.min(100, Math.max(0, usage))}%` }} />
                  </div>
                </div>
              ))}
              {data.cpuCores.length === 0 ? (
                <div className="app-surface-dense col-span-full rounded-md px-2 py-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                  {t("workspace.noCoreTelemetry")}
                </div>
              ) : null}
              {data.cpuCores.length > 12 ? (
                <div className="app-surface-dense col-span-full rounded-md px-2 py-1 text-[11px] text-[color:var(--theme-text-secondary)]">
                  {t("workspace.additionalCores", { count: data.cpuCores.length - 12 })}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex flex-col gap-2">
          <div className="app-surface-card rounded-xl p-2">
            <div className="inline-flex items-center gap-2 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
              <HardDrive className="h-3.5 w-3.5" />
              {t("workspace.diskPartitions")}
            </div>

            <div className="mt-1.5 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)] items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-2 pb-1.5 text-[11px] text-[color:var(--theme-text-secondary)]">
              <span>{t("workspace.mountColumn")}</span>
              <span className="text-right">{t("workspace.fileSystemColumn")}</span>
              <span className="text-right">{t("workspace.availableColumn")}</span>
              <span className="text-right">{t("workspace.totalLabel")}</span>
              <span className="text-right">{t("workspace.usePercentColumn")}</span>
            </div>

            <div className="mt-1.5 space-y-1">
              {diskRows.map((disk) => {
                const usedPercent = percent(disk.total - disk.available, disk.total);
                return (
                  <div
                    key={`${disk.name}-${disk.mountPoint}`}
                    className="app-surface-dense grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)] items-center gap-2 rounded-md px-2 py-1 text-xs"
                  >
                    <span className="truncate text-[color:var(--theme-text-primary)]">{disk.mountPoint}</span>
                    <span className="truncate text-right text-[color:var(--theme-text-secondary)]">{disk.fileSystem}</span>
                    <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(disk.available)}</span>
                    <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(disk.total)}</span>
                    <span className="text-right tabular-nums text-[color:var(--theme-text-primary)]">{usedPercent}%</span>
                  </div>
                );
              })}
              {diskRows.length === 0 ? (
                <div className="app-surface-dense rounded-md px-3 py-3 text-xs text-[color:var(--theme-text-secondary)]">
                  {t("workspace.noDiskData")}
                </div>
              ) : null}
            </div>
          </div>

          <div className="app-surface-card rounded-xl p-2">
            <div className="inline-flex items-center gap-2 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
              <HardDrive className="h-3.5 w-3.5" />
              {t("workspace.diskIoRanking")}
            </div>

            <div className="mt-2 grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-2 pb-2 text-[11px] text-[color:var(--theme-text-secondary)]">
              <span className="text-right">{t("workspace.rankColumn")}</span>
              <span>{t("workspace.deviceColumn")}</span>
              <span className="text-right">{t("workspace.readTotalColumn")}</span>
              <span className="text-right">{t("workspace.writeTotalColumn")}</span>
              <span className="text-right">{t("workspace.readPerSecondColumn")}</span>
              <span className="text-right">{t("workspace.writePerSecondColumn")}</span>
            </div>

            <div className="mt-2 space-y-1">
              {data.diskIo.map((item, idx) => {
                const rate = ioRates[item.device] ?? { readPerSec: 0, writePerSec: 0 };
                return (
                  <div
                    key={`io-${item.device}`}
                    className="app-surface-dense grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)] gap-2 rounded-md px-2 py-1 text-xs"
                  >
                    <span className="text-right text-[color:var(--theme-text-secondary)]">{t("workspace.rankValue", { index: idx + 1 })}</span>
                    <span className="truncate text-[color:var(--theme-text-primary)]">{item.device}</span>
                    <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(item.readBytes)}</span>
                    <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(item.writeBytes)}</span>
                    <span className="text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(rate.readPerSec)}/s</span>
                    <span className="text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(rate.writePerSec)}/s</span>
                  </div>
                );
              })}
              {data.diskIo.length === 0 ? (
                <div className="app-surface-dense rounded-md px-3 py-3 text-xs text-[color:var(--theme-text-secondary)]">
                  {t("workspace.noDiskIoData")}
                </div>
              ) : null}
            </div>
          </div>

          <div className="app-surface-card flex flex-col rounded-xl p-2">
            <div className="inline-flex items-center gap-2 text-[11px] tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
              <Network className="h-3.5 w-3.5" />
              {t("workspace.networkInterfaces")}
            </div>

            <div className="mt-1.5 grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)] items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-2 pb-1.5 text-[11px] text-[color:var(--theme-text-secondary)]">
              <span>{t("workspace.interfaceColumn")}</span>
              <span className="text-right">{t("workspace.rxShort")}</span>
              <span className="text-right">{t("workspace.txShort")}</span>
              <span className="text-right">{t("workspace.rxPacketsColumn")}</span>
              <span className="text-right">{t("workspace.txPacketsColumn")}</span>
            </div>

            <div className="mt-1.5 space-y-1">
              {networkRows.map((net) => (
                <div
                  key={net.interface}
                  className="app-surface-dense grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)] gap-2 rounded-md px-2 py-1 text-xs"
                >
                  <span className="truncate text-[color:var(--theme-text-primary)]">{net.interface}</span>
                  <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(net.received)}</span>
                  <span className="truncate text-right tabular-nums text-[color:var(--theme-text-secondary)]">{formatBytes(net.transmitted)}</span>
                  <span className="text-right tabular-nums text-[color:var(--theme-text-secondary)]">{net.packetsReceived}</span>
                  <span className="text-right tabular-nums text-[color:var(--theme-text-secondary)]">{net.packetsTransmitted}</span>
                </div>
              ))}
              {networkRows.length === 0 ? (
                <div className="app-surface-dense rounded-md px-3 py-3 text-xs text-[color:var(--theme-text-secondary)]">
                  {t("workspace.noNetworkData")}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
