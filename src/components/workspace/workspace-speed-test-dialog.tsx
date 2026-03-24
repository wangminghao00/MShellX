"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Gauge,
  RefreshCw,
  Square,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { ensureApiValue } from "@services/client/tauri-client";
import { runRemoteCommand } from "@services/api/remote-exec";
import { formatRate } from "@models/workspace/workspace-page-model";
import { WorkspaceTrendChart } from "./workspace-trend-chart";
import { useI18n } from "@hooks/app/use-i18n";

type WorkspaceSpeedTestDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isEnglish: boolean;
  sessionId?: string;
  connectionName?: string;
  connectionIp?: string;
  connectionOs?: string;
};

type SpeedTrendPoint = {
  time: number;
  rx: number;
  tx: number;
};

type ParsedSpeedSample = {
  downloadMbps: number;
  uploadMbps: number;
};

const SAMPLE_LIMIT = 8;
const SAMPLE_DELAY_MS = 900;

function isWindowsRemoteOs(value?: string) {
  return typeof value === "string" && value.toLowerCase().includes("windows");
}

function buildSpeedTestCommand(remoteOs?: string) {
  if (isWindowsRemoteOs(remoteOs)) {
    return `powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='SilentlyContinue'; $down=0; $up=0; if (Get-Command curl.exe -ErrorAction SilentlyContinue) { try { $down = [double](curl.exe -L --max-time 20 -o NUL -s -w '%{speed_download}' 'https://speed.cloudflare.com/__down?bytes=4000000') } catch {}; try { $uploadFile = Join-Path $env:TEMP 'mshellx-speed-upload.bin'; $upPayload = [byte[]]::new(1048576); (New-Object System.Random).NextBytes($upPayload); [System.IO.File]::WriteAllBytes($uploadFile, $upPayload); $up = [double](curl.exe --max-time 20 -o NUL -s -w '%{speed_upload}' -X POST --data-binary ('@' + $uploadFile) 'https://speed.cloudflare.com/__up'); Remove-Item $uploadFile -Force -ErrorAction SilentlyContinue } catch {} } else { try { $downloadFile = Join-Path $env:TEMP 'mshellx-speed-download.tmp'; $downloadWatch = [System.Diagnostics.Stopwatch]::StartNew(); Invoke-WebRequest -UseBasicParsing -Uri 'https://speed.cloudflare.com/__down?bytes=4000000' -OutFile $downloadFile | Out-Null; $downloadWatch.Stop(); if (Test-Path $downloadFile) { $downloadSize = (Get-Item $downloadFile).Length; if ($downloadWatch.Elapsed.TotalSeconds -gt 0) { $down = $downloadSize / $downloadWatch.Elapsed.TotalSeconds }; Remove-Item $downloadFile -Force -ErrorAction SilentlyContinue } } catch {}; try { $uploadPayload = [byte[]]::new(1048576); (New-Object System.Random).NextBytes($uploadPayload); $uploadWatch = [System.Diagnostics.Stopwatch]::StartNew(); Invoke-WebRequest -UseBasicParsing -Method Post -Uri 'https://speed.cloudflare.com/__up' -Body $uploadPayload | Out-Null; $uploadWatch.Stop(); if ($uploadWatch.Elapsed.TotalSeconds -gt 0) { $up = $uploadPayload.Length / $uploadWatch.Elapsed.TotalSeconds } } catch {} }; Write-Output ('down=' + $down + ' up=' + $up)"`;
  }
  return `sh -lc 'if ! command -v curl >/dev/null 2>&1; then echo "__MSHELLX_SPEED_ERROR__ curl unavailable"; exit 0; fi; down=$(curl -L --max-time 20 -o /dev/null -s -w "%{speed_download}" "https://speed.cloudflare.com/__down?bytes=4000000" || true); up=$(dd if=/dev/zero bs=262144 count=4 2>/dev/null | curl --max-time 20 -o /dev/null -s -w "%{speed_upload}" -X POST --data-binary @- "https://speed.cloudflare.com/__up" || true); echo "down=\${down:-0} up=\${up:-0}"'`;
}

function parseMetric(output: string, key: string) {
  const match = output.match(new RegExp(`${key}=([^\\s]+)`));
  return Number.parseFloat(match?.[1] ?? "0");
}

function parseSpeedSample(output: string): ParsedSpeedSample {
  if (output.includes("__MSHELLX_SPEED_ERROR__")) {
    throw new Error(
      output.replace("__MSHELLX_SPEED_ERROR__", "").trim() ||
        "Speed test unavailable",
    );
  }

  const downloadBytes = parseMetric(output, "down");
  const uploadBytes = parseMetric(output, "up");

  return {
    downloadMbps: Number.isFinite(downloadBytes)
      ? downloadBytes / 1024 / 1024
      : 0,
    uploadMbps: Number.isFinite(uploadBytes) ? uploadBytes / 1024 / 1024 : 0,
  };
}

export function WorkspaceSpeedTestDialog({
  open,
  onOpenChange,
  sessionId,
  connectionName,
  connectionIp,
  connectionOs,
}: WorkspaceSpeedTestDialogProps) {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [trend, setTrend] = useState<SpeedTrendPoint[]>([]);
  const [statusText, setStatusText] = useState("");
  const [sampleCount, setSampleCount] = useState(0);
  const runTokenRef = useRef(0);

  const labels = useMemo(
    () => ({
      title: t("workspaceSpeedTest.title"),
      subtitle: t("workspaceSpeedTest.subtitle"),
      rerun: t("workspaceSpeedTest.rerun"),
      stop: t("workspaceSpeedTest.stop"),
      noSession: t("workspaceSpeedTest.noSession"),
      empty: t("workspaceSpeedTest.empty"),
      download: t("workspaceSpeedTest.download"),
      upload: t("workspaceSpeedTest.upload"),
      peak: t("workspaceSpeedTest.peak"),
      average: t("workspaceSpeedTest.average"),
      samples: t("workspaceSpeedTest.samples"),
      testing: t("workspaceSpeedTest.testing"),
      complete: t("workspaceSpeedTest.complete"),
      chartTitle: t("workspaceSpeedTest.chartTitle"),
    }),
    [t],
  );

  const sessionLabel =
    connectionName && connectionIp
      ? `${connectionName} / ${connectionIp}`
      : connectionName || connectionIp || "-";

  const latestPoint = trend.at(-1) ?? null;
  const peakDown = useMemo(
    () => Math.max(0, ...trend.map((point) => point.rx)),
    [trend],
  );
  const peakUp = useMemo(
    () => Math.max(0, ...trend.map((point) => point.tx)),
    [trend],
  );
  const avgDown = useMemo(
    () =>
      trend.length > 0
        ? trend.reduce((sum, point) => sum + point.rx, 0) / trend.length
        : 0,
    [trend],
  );
  const avgUp = useMemo(
    () =>
      trend.length > 0
        ? trend.reduce((sum, point) => sum + point.tx, 0) / trend.length
        : 0,
    [trend],
  );
  const chartMax = useMemo(
    () => Math.max(0.1, ...trend.map((point) => Math.max(point.rx, point.tx))),
    [trend],
  );

  const stopTest = useCallback(() => {
    runTokenRef.current += 1;
    setRunning(false);
  }, []);

  const runTest = useCallback(async () => {
    if (!sessionId || running) {
      return;
    }
    const runToken = runTokenRef.current + 1;
    runTokenRef.current = runToken;
    setRunning(true);
    setTrend([]);
    setSampleCount(0);
    setStatusText(labels.testing);

    try {
      for (let index = 0; index < SAMPLE_LIMIT; index += 1) {
        if (runTokenRef.current !== runToken) {
          return;
        }

        const result = ensureApiValue(
          await runRemoteCommand(sessionId, buildSpeedTestCommand(connectionOs)),
        );
        const sample = parseSpeedSample(
          result.combined || result.stdout || result.stderr || "",
        );

        if (runTokenRef.current !== runToken) {
          return;
        }

        setTrend((prev) => [
          ...prev,
          {
            time: Date.now(),
            rx: sample.downloadMbps,
            tx: sample.uploadMbps,
          },
        ]);
        setSampleCount(index + 1);

        if (index < SAMPLE_LIMIT - 1) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, SAMPLE_DELAY_MS),
          );
        }
      }

      if (runTokenRef.current === runToken) {
        setStatusText(labels.complete);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (runTokenRef.current === runToken) {
        setStatusText(message);
      }
    } finally {
      if (runTokenRef.current === runToken) {
        setRunning(false);
      }
    }
  }, [connectionOs, labels.complete, labels.testing, running, sessionId]);

  useEffect(() => {
    if (!open || !sessionId || trend.length > 0 || running) {
      return;
    }
    void runTest();
  }, [open, runTest, running, sessionId, trend.length]);

  useEffect(() => {
    if (!open) {
      runTokenRef.current += 1;
      setRunning(false);
      setTrend([]);
      setStatusText("");
      setSampleCount(0);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-surface-overlay flex h-[33vh] w-[20vw] min-h-[18rem] min-w-0 max-w-[20vw] flex-col rounded-[18px] p-0 text-[color:var(--theme-text-primary)] sm:w-[20vw]">
        <div className="border-b border-[color:var(--theme-border-primary)] px-3 py-2.5">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <Gauge className="h-4 w-4 text-[var(--theme-accent-primary)]" />
            {labels.title}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
            {labels.subtitle}: {sessionLabel}
          </DialogDescription>
        </div>

        <div className="flex min-h-0 flex-1 flex-col space-y-3 overflow-hidden p-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 py-2.5">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
                <ArrowDown className="h-3.5 w-3.5 text-[var(--ws-chart-rx)]" />
                {labels.download}
              </div>
              <div className="mt-1 text-[15px] font-semibold text-[color:var(--theme-text-primary)]">
                {formatRate(latestPoint?.rx ?? 0)}
              </div>
              <div className="mt-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {labels.peak}: {formatRate(peakDown)}
              </div>
            </div>
            <div className="rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 py-2.5">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
                <ArrowUp className="h-3.5 w-3.5 text-[var(--ws-chart-tx)]" />
                {labels.upload}
              </div>
              <div className="mt-1 text-[15px] font-semibold text-[color:var(--theme-text-primary)]">
                {formatRate(latestPoint?.tx ?? 0)}
              </div>
              <div className="mt-1 text-[10px] text-[color:var(--theme-text-secondary)]">
                {labels.peak}: {formatRate(peakUp)}
              </div>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)]">
            <div className="flex items-center justify-between border-b border-[color:var(--theme-border-primary)] px-3 py-2">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[color:var(--theme-text-secondary)]">
                  {labels.chartTitle}
                </div>
                <div className="mt-0.5 text-[10px] text-[color:var(--theme-text-secondary)]">
                  {labels.samples}: {sampleCount} · {labels.average}: {formatRate(avgDown)} / {formatRate(avgUp)}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={running ? stopTest : () => void runTest()}
                disabled={!sessionId}
                className="h-8 border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 text-xs"
              >
                {running ? (
                  <Square className="mr-1.5 h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                )}
                {running ? labels.stop : labels.rerun}
              </Button>
            </div>
            <div className="min-h-0 flex-1 px-2 py-2">
              {sessionId && trend.length > 0 ? (
                <WorkspaceTrendChart
                  data={trend}
                  yMax={chartMax}
                  rxLabel={labels.download}
                  txLabel={labels.upload}
                />
              ) : (
                <div className="flex h-full items-center justify-center px-3 text-center text-[11px] text-[color:var(--theme-text-secondary)]">
                  {sessionId ? statusText || labels.empty : labels.noSession}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] px-3 py-2 text-[11px] text-[color:var(--theme-text-secondary)]">
            {statusText || (running ? labels.testing : labels.complete)}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
