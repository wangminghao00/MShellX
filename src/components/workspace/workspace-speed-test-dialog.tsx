"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Dialog, DialogContent, DialogTitle } from "@components/ui/dialog";
import { useI18n } from "@hooks/app/use-i18n";
import { formatRate } from "@models/workspace/workspace-page-model";
import { runRemoteCommand } from "@services/api/remote-exec";
import { ensureApiValue } from "@services/client/tauri-client";
import { isWindowsTargetOs } from "@utils/shell-command";
import { WorkspaceTrendChart } from "./workspace-trend-chart";

type WorkspaceSpeedTestDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

function buildSpeedTestCommand(remoteOs?: string) {
  if (isWindowsTargetOs(remoteOs)) {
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
      output.replace("__MSHELLX_SPEED_ERROR__", "").trim() || "Speed test unavailable",
    );
  }

  const downloadBytes = parseMetric(output, "down");
  const uploadBytes = parseMetric(output, "up");

  return {
    downloadMbps: Number.isFinite(downloadBytes) ? downloadBytes / 1024 / 1024 : 0,
    uploadMbps: Number.isFinite(uploadBytes) ? uploadBytes / 1024 / 1024 : 0,
  };
}

export function WorkspaceSpeedTestDialog({
  open,
  onOpenChange,
  sessionId,
  connectionOs,
}: WorkspaceSpeedTestDialogProps) {
  const { t } = useI18n();
  const [running, setRunning] = useState(false);
  const [trend, setTrend] = useState<SpeedTrendPoint[]>([]);
  const [sampleCount, setSampleCount] = useState(0);
  const runTokenRef = useRef(0);

  const labels = useMemo(
    () => ({
      download: t("workspaceSpeedTest.download"),
      upload: t("workspaceSpeedTest.upload"),
      average: t("workspaceSpeedTest.average"),
      samples: t("workspaceSpeedTest.samples"),
      chartTitle: t("workspaceSpeedTest.chartTitle"),
      horizon: t("workspaceSpeedTest.horizon"),
    }),
    [t],
  );

  const trendData = trend;
  const downloadTrendData = useMemo(
    () => trendData.map((point) => ({ time: point.time, rx: point.rx, tx: 0 })),
    [trendData],
  );
  const uploadTrendData = useMemo(
    () => trendData.map((point) => ({ time: point.time, rx: 0, tx: point.tx })),
    [trendData],
  );
  const avgDown = useMemo(
    () => (trend.length > 0 ? trend.reduce((sum, point) => sum + point.rx, 0) / trend.length : 0),
    [trend],
  );
  const avgUp = useMemo(
    () => (trend.length > 0 ? trend.reduce((sum, point) => sum + point.tx, 0) / trend.length : 0),
    [trend],
  );
  const downChartMax = useMemo(
    () => Math.max(0.1, ...trend.map((point) => point.rx)),
    [trend],
  );
  const upChartMax = useMemo(
    () => Math.max(0.1, ...trend.map((point) => point.tx)),
    [trend],
  );
  const speedChartThemeVars = {
    "--ws-chart-grid": "var(--theme-border-secondary)",
    "--ws-chart-grid-soft": "var(--theme-border-primary)",
    "--ws-chart-rx": "var(--theme-success)",
    "--ws-chart-rx-fill": "var(--theme-success)",
    "--ws-chart-tx": "var(--theme-info)",
    "--ws-chart-tx-fill": "var(--theme-info)",
    "--ws-chart-focus": "var(--theme-accent-primary)",
    "--ws-chart-axis-label": "var(--theme-text-secondary)",
    "--ws-chart-tooltip-bg": "var(--app-panel-bg)",
    "--ws-chart-tooltip-border": "var(--theme-border-primary)",
    "--ws-chart-tooltip-shadow": "0 14px 34px var(--theme-shadow-color)",
    "--ws-chart-tooltip-text": "var(--theme-text-primary)",
  } as CSSProperties;

  const runTest = useCallback(async () => {
    if (!sessionId || running) {
      return;
    }

    const runToken = runTokenRef.current + 1;
    runTokenRef.current = runToken;
    setRunning(true);
    setTrend([]);
    setSampleCount(0);

    try {
      for (let index = 0; index < SAMPLE_LIMIT; index += 1) {
        if (runTokenRef.current !== runToken) {
          return;
        }

        const result = ensureApiValue(
          await runRemoteCommand(sessionId, buildSpeedTestCommand(connectionOs)),
        );
        const sample = parseSpeedSample(result.combined || result.stdout || result.stderr || "");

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
          await new Promise((resolve) => window.setTimeout(resolve, SAMPLE_DELAY_MS));
        }
      }
    } catch {
      // Ignore sample errors in UI: keep chart area stable and avoid extra description churn.
    } finally {
      if (runTokenRef.current === runToken) {
        setRunning(false);
      }
    }
  }, [connectionOs, running, sessionId]);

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
      setSampleCount(0);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="app-surface-dense w-[min(94vw,860px)] max-w-[860px] rounded-2xl border border-[color:var(--theme-border-primary)] p-4 shadow-none sm:p-5"
      >
        <DialogTitle className="sr-only">{t("workspaceSpeedTest.title")}</DialogTitle>
        <section className="min-w-0" style={speedChartThemeVars}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-[color:var(--theme-text-secondary)]">
                {labels.chartTitle}
              </div>
              <div className="mt-1 text-xs text-[color:var(--theme-text-secondary)]">
                {labels.samples}: {sampleCount} · {labels.horizon}
              </div>
            </div>
            <div className="text-xs text-[color:var(--theme-text-secondary)]">
              <span className="mr-2">{labels.average}</span>
              <span className="font-medium text-[color:var(--theme-text-primary)]">
                {formatRate(avgDown)} / {formatRate(avgUp)}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-1 text-xs text-[color:var(--theme-text-secondary)]">{labels.download}</div>
              <div className="h-[148px]">
                <WorkspaceTrendChart
                  data={downloadTrendData}
                  yMax={downChartMax}
                  rxLabel={labels.download}
                  showTx={false}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs text-[color:var(--theme-text-secondary)]">{labels.upload}</div>
              <div className="h-[148px]">
                <WorkspaceTrendChart
                  data={uploadTrendData}
                  yMax={upChartMax}
                  txLabel={labels.upload}
                  showRx={false}
                />
              </div>
            </div>
            {trendData.length === 0 ? (
              <div className="py-2 text-xs text-[color:var(--theme-text-secondary)]">0 / {SAMPLE_LIMIT}</div>
            ) : null}
          </div>

          <div className="mt-3 grid gap-2 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_70%,transparent)] pt-3 text-xs sm:grid-cols-2">
            <div className="px-1 py-1 text-[color:var(--theme-text-secondary)]">
              <span>{labels.download} {labels.average}</span>
              <span className="ml-2 font-medium text-[color:var(--theme-text-primary)]">
                {formatRate(avgDown)}
              </span>
            </div>
            <div className="px-1 py-1 text-[color:var(--theme-text-secondary)]">
              <span>{labels.upload} {labels.average}</span>
              <span className="ml-2 font-medium text-[color:var(--theme-text-primary)]">
                {formatRate(avgUp)}
              </span>
            </div>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
