"use client";

import { Clipboard, Shield } from "lucide-react";
import type { RefObject } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import {
  type DesktopSessionSnapshot,
  type VncCustomCaCertificate,
  type VncTrustedCertificate,
} from "@services/api/desktop-sessions";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";

type ScaleMode = "fit" | "fill" | "actual" | "custom";
type BandwidthMode = "auto" | "manual" | "unlimited";

type ViewerStats = {
  droppedRecords: number;
  queuedRecords: number;
  surface: { width: number; height: number };
};

type WorkspaceDesktopSidebarProps = {
  isEnglish: boolean;
  protocol: "vnc" | "rdp";
  snapshot: DesktopSessionSnapshot | null;
  clipboardText: string;
  scaleMode: ScaleMode;
  zoomInput: string;
  targetFpsInput: string;
  bandwidthMode: BandwidthMode;
  bandwidthLimitInput: string;
  viewerStats: ViewerStats;
  remoteWidth: number;
  remoteHeight: number;
  trustedCertificates: VncTrustedCertificate[];
  customCas: VncCustomCaCertificate[];
  eventLog: string[];
  certificateInputRef: RefObject<HTMLInputElement | null>;
  specialKeys: Array<[string, string[]]>;
  onClipboardTextChange: (value: string) => void;
  onScaleModeChange: (value: ScaleMode) => void;
  onZoomInputChange: (value: string) => void;
  onTargetFpsInputChange: (value: string) => void;
  onBandwidthModeChange: (value: BandwidthMode) => void;
  onBandwidthLimitInputChange: (value: string) => void;
  onPushClipboard: () => void;
  onApplyTargetFps: () => void;
  onApplyBandwidth: () => void;
  onSendKeyCombo: (keys: string[]) => void;
  onApproveCertificate: () => void;
  onImportCustomCa: (file: File) => void;
  onRevokeCertificate: (fingerprintSha256: string) => void;
  onRevokeCustomCa: (fingerprintSha256: string) => void;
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
  if (ageSeconds < 5) return t("workspaceDesktopSidebar.justNow");
  if (ageSeconds < 60) return t("workspaceDesktopSidebar.secondsAgo", { count: ageSeconds });
  if (ageSeconds < 3600) {
    const minutes = Math.floor(ageSeconds / 60);
    return t("workspaceDesktopSidebar.minutesAgo", { count: minutes });
  }
  const hours = Math.floor(ageSeconds / 3600);
  return t("workspaceDesktopSidebar.hoursAgo", { count: hours });
}

function formatWorkerId(value: string | null | undefined) {
  if (!value) return "--";
  return value.length <= 18 ? value : `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export function WorkspaceDesktopSidebar({
  protocol,
  snapshot,
  clipboardText,
  scaleMode,
  zoomInput,
  targetFpsInput,
  bandwidthMode,
  bandwidthLimitInput,
  viewerStats,
  remoteWidth,
  remoteHeight,
  trustedCertificates,
  customCas,
  eventLog,
  certificateInputRef,
  specialKeys,
  onClipboardTextChange,
  onScaleModeChange,
  onZoomInputChange,
  onTargetFpsInputChange,
  onBandwidthModeChange,
  onBandwidthLimitInputChange,
  onPushClipboard,
  onApplyTargetFps,
  onApplyBandwidth,
  onSendKeyCombo,
  onApproveCertificate,
  onImportCustomCa,
  onRevokeCertificate,
  onRevokeCustomCa,
}: WorkspaceDesktopSidebarProps) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-auto">
      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          <Clipboard className="h-4 w-4" />
          {t("workspaceDesktopSidebar.clipboardOverrides")}
        </div>
        <div className="grid gap-3">
          <Input
            value={clipboardText}
            onChange={(event) => onClipboardTextChange(event.target.value)}
            placeholder={t("workspaceDesktopSidebar.clipboardText")}
          />
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onPushClipboard}>
              {t("workspaceDesktopSidebar.pushClipboard")}
            </Button>
            <Select value={scaleMode} onValueChange={(value) => onScaleModeChange(value as ScaleMode)}>
              <SelectTrigger className="h-9 rounded-2xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fit">{t("workspaceDesktopSidebar.fit")}</SelectItem>
                <SelectItem value="fill">{t("workspaceDesktopSidebar.fill")}</SelectItem>
                <SelectItem value="actual">1:1</SelectItem>
                <SelectItem value="custom">{t("workspaceDesktopSidebar.custom")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <Input
              value={zoomInput}
              onChange={(event) => onZoomInputChange(event.target.value)}
              placeholder={t("workspaceDesktopSidebar.zoomPlaceholder")}
            />
            <Input
              value={targetFpsInput}
              onChange={(event) => onTargetFpsInputChange(event.target.value)}
              placeholder={t("workspaceDesktopSidebar.targetFpsPlaceholder")}
            />
          </div>
          <div className="flex gap-2">
            <Select
              value={bandwidthMode}
              onValueChange={(value) => onBandwidthModeChange(value as BandwidthMode)}
            >
              <SelectTrigger className="h-9 rounded-2xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t("workspaceDesktopSidebar.auto")}</SelectItem>
                <SelectItem value="manual">{t("workspaceDesktopSidebar.manual")}</SelectItem>
                <SelectItem value="unlimited">{t("workspaceDesktopSidebar.unlimited")}</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={bandwidthLimitInput}
              onChange={(event) => onBandwidthLimitInputChange(event.target.value)}
              disabled={bandwidthMode !== "manual"}
              placeholder={t("workspaceDesktopSidebar.bandwidthPlaceholder")}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onApplyTargetFps}>
              {t("workspaceDesktopSidebar.applyFps")}
            </Button>
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onApplyBandwidth}>
              {t("workspaceDesktopSidebar.applyBandwidth")}
            </Button>
            {specialKeys.map(([label, keys]) => (
              <Button
                key={label}
                size="sm"
                variant="outline"
                className="rounded-2xl"
                onClick={() => onSendKeyCombo(keys)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {t("workspaceDesktopSidebar.telemetry")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>{snapshot?.metadata.host ?? "--"}:{snapshot?.metadata.port ?? "--"}</div>
          <div>{remoteWidth} x {remoteHeight}</div>
          <div>{formatBytes(snapshot?.metrics.renderBytes ?? 0)}</div>
          <div>{(snapshot?.metrics.averageFps ?? 0).toFixed(1)} FPS</div>
          <div>
            {t("workspaceDesktopSidebar.encoding")}: {snapshot?.transport.effectiveEncoding ?? "--"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.backendQueue")}: {snapshot?.transport.queueDepth ?? 0}
            {" / "}
            {snapshot?.transport.backlog ?? 0}
          </div>
          <div>
            {t("workspaceDesktopSidebar.viewerQueue")}: {snapshot?.transport.viewerQueueDepth ?? viewerStats.queuedRecords}
          </div>
          <div>
            {t("workspaceDesktopSidebar.drops")}: {snapshot?.transport.droppedFrames ?? 0}
            {" / "}
            {snapshot?.transport.viewerDroppedFrames ?? viewerStats.droppedRecords}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {t("workspaceDesktopSidebar.workerHa")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {t("workspaceDesktopSidebar.state")}: {snapshot?.workerState ?? "--"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.runtime")}: {snapshot?.transport.workerRuntime ?? "--"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.generation")}: {snapshot?.transport.workerGeneration ?? 0}
          </div>
          <div>
            {t("workspaceDesktopSidebar.heartbeat")}: {formatHeartbeat(snapshot?.transport.workerHeartbeatAt, t)}
          </div>
          <div>
            {t("workspaceDesktopSidebar.restarts")}: {snapshot?.transport.restartCount ?? 0}
          </div>
          <div>
            {t("workspaceDesktopSidebar.stalls")}: {snapshot?.transport.stallCount ?? 0}
          </div>
          <div>
            {t("workspaceDesktopSidebar.viewer")}: {snapshot?.transport.viewerAttached ? t("workspaceDesktopSidebar.attached") : t("workspaceDesktopSidebar.detached")}
          </div>
          <div>
            {t("workspaceDesktopSidebar.decode")}: {formatLatency(snapshot?.transport.decodeMsAvg ?? 0)}
          </div>
          <div>
            {t("workspaceDesktopSidebar.upload")}: {formatLatency(snapshot?.transport.uploadMsAvg ?? 0)}
          </div>
          <div className="break-all">
            {t("workspaceDesktopSidebar.workerId")}: {formatWorkerId(snapshot?.transport.workerId)}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {t("workspaceDesktopSidebar.renderer")}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {snapshot?.renderer.engine ?? "--"} / {snapshot?.renderer.renderer ?? "--"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.transport")}: {snapshot?.renderer.transport ?? "--"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.pixelFormat")}: {snapshot?.renderer.pixelFormat ?? "--"}
          </div>
          <div>
            GPU: {snapshot?.renderer.gpuAccelerated ? "on" : "off"}
          </div>
          <div>
            {t("workspaceDesktopSidebar.rustZeroCopy")}: {snapshot?.renderer.rustZeroCopyPipeline ? "on" : "off"}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          <Shield className="h-4 w-4" />
          {t("workspaceDesktopSidebar.security")}
        </div>
        <div className="space-y-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>{snapshot?.metadata.security?.securityLabel ?? "--"}</div>
          <div>{snapshot?.metadata.security?.tlsValidation ?? "--"}</div>
          <div className="break-all">
            {snapshot?.metadata.security?.peerCertificateFingerprintSha256 ?? "--"}
          </div>
        </div>
        {protocol === "vnc" ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onApproveCertificate}>
                {t("workspaceDesktopSidebar.approve")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="rounded-2xl"
                onClick={() => certificateInputRef.current?.click()}
              >
                {t("workspaceDesktopSidebar.importCa")}
              </Button>
              <input
                ref={certificateInputRef}
                type="file"
                className="hidden"
                accept=".pem,.crt,.cer"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  onImportCustomCa(file);
                  event.target.value = "";
                }}
              />
            </div>
            <div>{t("workspaceDesktopSidebar.trustedFingerprints")}: {trustedCertificates.length}</div>
            <div>{t("workspaceDesktopSidebar.customCas")}: {customCas.length}</div>
            {trustedCertificates.slice(0, 3).map((item) => (
              <Button
                key={item.fingerprintSha256}
                size="sm"
                variant="outline"
                className="w-full justify-start rounded-2xl"
                onClick={() => onRevokeCertificate(item.fingerprintSha256)}
              >
                {item.fingerprintSha256.slice(0, 18)}...
              </Button>
            ))}
            {customCas.slice(0, 3).map((item) => (
              <Button
                key={item.fingerprintSha256}
                size="sm"
                variant="outline"
                className="w-full justify-start rounded-2xl"
                onClick={() => onRevokeCustomCa(item.fingerprintSha256)}
              >
                {item.displayName}
              </Button>
            ))}
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {t("workspaceDesktopSidebar.log")}
        </div>
        <div className="space-y-2 text-xs text-[color:var(--theme-text-secondary)]">
          {eventLog.length === 0 ? (
            <div>{t("workspaceDesktopSidebar.noViewerEvents")}</div>
          ) : (
            eventLog.map((entry, index) => (
              <div
                key={`${entry}-${index}`}
                className="rounded-2xl border border-[color:var(--theme-border-primary)] px-3 py-2"
              >
                {entry}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
