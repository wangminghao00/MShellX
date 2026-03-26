"use client";

import { Clipboard } from "lucide-react";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import { type DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";

type ViewerStats = {
  droppedRecords: number;
  queuedRecords: number;
  surface: { width: number; height: number };
};

type DesktopSessionSidebarProps = {
  snapshot: DesktopSessionSnapshot | null;
  clipboardText: string;
  clipboardEnabled: boolean;
  keyboardEnabled: boolean;
  viewerStats: ViewerStats;
  remoteWidth: number;
  remoteHeight: number;
  specialKeys: Array<[string, string[]]>;
  onClipboardTextChange: (value: string) => void;
  onPushClipboard: () => void;
  onSendKeyCombo: (keys: string[]) => void;
  variant?: "stacked" | "singleCard";
  className?: string;
};

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let next = value;
  let index = 0;
  while (next >= 1024 && index < units.length - 1) {
    next /= 1024;
    index += 1;
  }
  return `${next.toFixed(next >= 100 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatLatency(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0.0 ms";
  return `${value.toFixed(1)} ms`;
}

function formatHeartbeat(
  value: number | null | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (!value || !Number.isFinite(value)) return "--";
  const ageSeconds = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (ageSeconds < 5) return t("desktopSessionSidebar.justNow");
  if (ageSeconds < 60) return t("desktopSessionSidebar.secondsAgo", { count: ageSeconds });
  if (ageSeconds < 3600) {
    const minutes = Math.floor(ageSeconds / 60);
    return t("desktopSessionSidebar.minutesAgo", { count: minutes });
  }
  const hours = Math.floor(ageSeconds / 3600);
  return t("desktopSessionSidebar.hoursAgo", { count: hours });
}

function formatWorkerId(value: string | null | undefined) {
  if (!value) return "--";
  return value.length <= 18 ? value : `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export function DesktopSessionSidebar({
  snapshot,
  clipboardText,
  clipboardEnabled,
  keyboardEnabled,
  viewerStats,
  remoteWidth,
  remoteHeight,
  specialKeys,
  onClipboardTextChange,
  onPushClipboard,
  onSendKeyCombo,
  variant = "stacked",
  className,
}: DesktopSessionSidebarProps) {
  const { t } = useI18n();
  const singleCard = variant === "singleCard";
  const sectionClass = singleCard
    ? "border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] pb-5 last:border-b-0 last:pb-0"
    : "rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4";
  const sectionBodyClass = singleCard ? "mt-3 grid gap-3" : "grid gap-3";
  const sectionTitleClass = singleCard
    ? "flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]"
    : "mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]";

  return (
    <div
      className={cn(
        singleCard
          ? "flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,var(--theme-bg-secondary)_22%)] shadow-[0_20px_50px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md"
          : "flex min-h-0 flex-col gap-4 overflow-auto",
        className,
      )}
    >
      <div className={cn(singleCard ? "min-h-0 flex-1 overflow-auto px-5 py-5" : "")}>
      <section className={sectionClass}>
        <div className={sectionTitleClass}>
          <Clipboard className="h-4 w-4" />
          {t("desktopSessionSidebar.clipboardOverrides")}
        </div>
        <div className={sectionBodyClass}>
          <Input
            value={clipboardText}
            onChange={(event) => onClipboardTextChange(event.target.value)}
            disabled={!clipboardEnabled}
            placeholder={t("desktopSessionSidebar.clipboardText")}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="rounded-2xl"
              disabled={!clipboardEnabled}
              onClick={onPushClipboard}
            >
              {t("desktopSessionSidebar.pushClipboard")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {specialKeys.map(([label, keys]) => (
              <Button
                key={label}
                size="sm"
                variant="outline"
                className="rounded-2xl"
                disabled={!keyboardEnabled}
                onClick={() => onSendKeyCombo(keys)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
        <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
          {t("desktopSessionSidebar.telemetry")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>{snapshot?.metadata.host ?? "--"}:{snapshot?.metadata.port ?? "--"}</div>
          <div>{remoteWidth} x {remoteHeight}</div>
          <div>{formatBytes(snapshot?.metrics.renderBytes ?? 0)}</div>
          <div>{(snapshot?.metrics.averageFps ?? 0).toFixed(1)} FPS</div>
          <div>
            {t("desktopSessionSidebar.encoding")}: {snapshot?.transport.effectiveEncoding ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.backendQueue")}: {snapshot?.transport.queueDepth ?? 0}
            {" / "}
            {snapshot?.transport.backlog ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.viewerQueue")}: {snapshot?.transport.viewerQueueDepth ?? viewerStats.queuedRecords}
          </div>
          <div>
            {t("desktopSessionSidebar.drops")}: {snapshot?.transport.droppedFrames ?? 0}
            {" / "}
            {snapshot?.transport.viewerDroppedFrames ?? viewerStats.droppedRecords}
          </div>
        </div>
      </section>

      <section className={cn(sectionClass, singleCard ? "mt-5" : "")}>
        <div className={cn(sectionTitleClass, singleCard ? "" : "mb-3")}>
          {t("desktopSessionSidebar.workerHa")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {t("desktopSessionSidebar.state")}: {snapshot?.workerState ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.runtime")}: {snapshot?.transport.workerRuntime ?? "--"}
          </div>
          <div>
            {t("desktopSessionSidebar.generation")}: {snapshot?.transport.workerGeneration ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.heartbeat")}: {formatHeartbeat(snapshot?.transport.workerHeartbeatAt, t)}
          </div>
          <div>
            {t("desktopSessionSidebar.restarts")}: {snapshot?.transport.restartCount ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.stalls")}: {snapshot?.transport.stallCount ?? 0}
          </div>
          <div>
            {t("desktopSessionSidebar.viewer")}: {snapshot?.transport.viewerAttached ? t("desktopSessionSidebar.attached") : t("desktopSessionSidebar.detached")}
          </div>
          <div>
            {t("desktopSessionSidebar.decode")}: {formatLatency(snapshot?.transport.decodeMsAvg ?? 0)}
          </div>
          <div>
            {t("desktopSessionSidebar.upload")}: {formatLatency(snapshot?.transport.uploadMsAvg ?? 0)}
          </div>
          <div className="break-all">
            {t("desktopSessionSidebar.workerId")}: {formatWorkerId(snapshot?.transport.workerId)}
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
