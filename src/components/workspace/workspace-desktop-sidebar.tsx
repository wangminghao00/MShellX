"use client";

import { Clipboard, Shield } from "lucide-react";
import type { RefObject } from "react";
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

function formatHeartbeat(value: number | null | undefined, isEnglish: boolean) {
  if (!value || !Number.isFinite(value)) return "--";
  const ageSeconds = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (ageSeconds < 5) return isEnglish ? "just now" : "刚刚";
  if (ageSeconds < 60) return isEnglish ? `${ageSeconds}s ago` : `${ageSeconds} 秒前`;
  if (ageSeconds < 3600) {
    const minutes = Math.floor(ageSeconds / 60);
    return isEnglish ? `${minutes}m ago` : `${minutes} 分钟前`;
  }
  const hours = Math.floor(ageSeconds / 3600);
  return isEnglish ? `${hours}h ago` : `${hours} 小时前`;
}

function formatWorkerId(value: string | null | undefined) {
  if (!value) return "--";
  return value.length <= 18 ? value : `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export function WorkspaceDesktopSidebar({
  isEnglish,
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
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-auto">
      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          <Clipboard className="h-4 w-4" />
          {isEnglish ? "Clipboard / Overrides" : "剪贴板 / 高级覆盖"}
        </div>
        <div className="grid gap-3">
          <Input
            value={clipboardText}
            onChange={(event) => onClipboardTextChange(event.target.value)}
            placeholder={isEnglish ? "Clipboard text" : "剪贴板文本"}
          />
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onPushClipboard}>
              {isEnglish ? "Push Clipboard" : "推送剪贴板"}
            </Button>
            <Select value={scaleMode} onValueChange={(value) => onScaleModeChange(value as ScaleMode)}>
              <SelectTrigger className="h-9 rounded-2xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fit">Fit</SelectItem>
                <SelectItem value="fill">Fill</SelectItem>
                <SelectItem value="actual">1:1</SelectItem>
                <SelectItem value="custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <Input
              value={zoomInput}
              onChange={(event) => onZoomInputChange(event.target.value)}
              placeholder="Zoom %"
            />
            <Input
              value={targetFpsInput}
              onChange={(event) => onTargetFpsInputChange(event.target.value)}
              placeholder="Target FPS"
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
                <SelectItem value="auto">Auto</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
                <SelectItem value="unlimited">Unlimited</SelectItem>
              </SelectContent>
            </Select>
            <Input
              value={bandwidthLimitInput}
              onChange={(event) => onBandwidthLimitInputChange(event.target.value)}
              disabled={bandwidthMode !== "manual"}
              placeholder="KiB/s"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onApplyTargetFps}>
              FPS
            </Button>
            <Button size="sm" variant="secondary" className="rounded-2xl" onClick={onApplyBandwidth}>
              Bandwidth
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
          {isEnglish ? "Telemetry" : "遥测"}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>{snapshot?.metadata.host ?? "--"}:{snapshot?.metadata.port ?? "--"}</div>
          <div>{remoteWidth} x {remoteHeight}</div>
          <div>{formatBytes(snapshot?.metrics.renderBytes ?? 0)}</div>
          <div>{(snapshot?.metrics.averageFps ?? 0).toFixed(1)} FPS</div>
          <div>
            {isEnglish ? "encoding" : "编码"}: {snapshot?.transport.effectiveEncoding ?? "--"}
          </div>
          <div>
            {isEnglish ? "backend queue" : "后端队列"}: {snapshot?.transport.queueDepth ?? 0}
            {" / "}
            {snapshot?.transport.backlog ?? 0}
          </div>
          <div>
            {isEnglish ? "viewer queue" : "前端队列"}: {snapshot?.transport.viewerQueueDepth ?? viewerStats.queuedRecords}
          </div>
          <div>
            {isEnglish ? "drops" : "丢帧"}: {snapshot?.transport.droppedFrames ?? 0}
            {" / "}
            {snapshot?.transport.viewerDroppedFrames ?? viewerStats.droppedRecords}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {isEnglish ? "Worker / HA" : "Worker / 高可用"}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {isEnglish ? "state" : "状态"}: {snapshot?.workerState ?? "--"}
          </div>
          <div>
            {isEnglish ? "runtime" : "运行时"}: {snapshot?.transport.workerRuntime ?? "--"}
          </div>
          <div>
            {isEnglish ? "generation" : "代次"}: {snapshot?.transport.workerGeneration ?? 0}
          </div>
          <div>
            {isEnglish ? "heartbeat" : "心跳"}: {formatHeartbeat(snapshot?.transport.workerHeartbeatAt, isEnglish)}
          </div>
          <div>
            {isEnglish ? "restarts" : "重启次数"}: {snapshot?.transport.restartCount ?? 0}
          </div>
          <div>
            {isEnglish ? "stalls" : "停滞次数"}: {snapshot?.transport.stallCount ?? 0}
          </div>
          <div>
            {isEnglish ? "viewer" : "查看器"}: {snapshot?.transport.viewerAttached ? (isEnglish ? "attached" : "已附着") : (isEnglish ? "detached" : "未附着")}
          </div>
          <div>
            {isEnglish ? "decode" : "解码"}: {formatLatency(snapshot?.transport.decodeMsAvg ?? 0)}
          </div>
          <div>
            {isEnglish ? "upload" : "上传"}: {formatLatency(snapshot?.transport.uploadMsAvg ?? 0)}
          </div>
          <div className="break-all">
            {isEnglish ? "worker id" : "Worker ID"}: {formatWorkerId(snapshot?.transport.workerId)}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          {isEnglish ? "Renderer" : "渲染器"}
        </div>
        <div className="grid gap-2 text-sm text-[color:var(--theme-text-secondary)]">
          <div>
            {snapshot?.renderer.engine ?? "--"} / {snapshot?.renderer.renderer ?? "--"}
          </div>
          <div>
            {isEnglish ? "transport" : "传输"}: {snapshot?.renderer.transport ?? "--"}
          </div>
          <div>
            {isEnglish ? "pixel format" : "像素格式"}: {snapshot?.renderer.pixelFormat ?? "--"}
          </div>
          <div>
            GPU: {snapshot?.renderer.gpuAccelerated ? "on" : "off"}
          </div>
          <div>
            {isEnglish ? "Rust zero-copy" : "Rust 零拷贝"}: {snapshot?.renderer.rustZeroCopyPipeline ? "on" : "off"}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
          <Shield className="h-4 w-4" />
          {isEnglish ? "Security" : "安全"}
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
                {isEnglish ? "Approve" : "批准"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="rounded-2xl"
                onClick={() => certificateInputRef.current?.click()}
              >
                {isEnglish ? "Import CA" : "导入 CA"}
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
            <div>{isEnglish ? "Trusted fingerprints" : "可信指纹"}: {trustedCertificates.length}</div>
            <div>{isEnglish ? "Custom CAs" : "自定义 CA"}: {customCas.length}</div>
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
          {isEnglish ? "Log" : "日志"}
        </div>
        <div className="space-y-2 text-xs text-[color:var(--theme-text-secondary)]">
          {eventLog.length === 0 ? (
            <div>{isEnglish ? "No viewer events yet." : "当前没有查看器事件。"}</div>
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
