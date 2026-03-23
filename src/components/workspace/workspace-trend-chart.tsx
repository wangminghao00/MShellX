"use client";

import { useId, useMemo, useRef, useState } from "react";

type TrendPoint = {
  time: string | number;
  rx: number;
  tx: number;
};

type ChartPoint = {
  x: number;
  y: number;
};

type HoverState = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

type WorkspaceTrendChartProps = {
  data: TrendPoint[];
  yMax: number;
  rxLabel?: string;
  txLabel?: string;
};

const VIEWBOX_WIDTH = 240;
const VIEWBOX_HEIGHT = 92;
const AXIS_LEFT = 36;
const AXIS_RIGHT = 8;
const AXIS_TOP = 16;
const AXIS_BOTTOM = 24;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function niceNumber(value: number, round: boolean) {
  if (value <= 0 || !Number.isFinite(value)) return 0;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  let niceFraction: number;
  if (round) {
    if (fraction < 1.5) niceFraction = 1;
    else if (fraction < 3) niceFraction = 2;
    else if (fraction < 7) niceFraction = 5;
    else niceFraction = 10;
  } else {
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
  }
  return niceFraction * 10 ** exponent;
}

function createSmoothPath(points: ChartPoint[]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;

  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;
    const controlX = previous.x + (current.x - previous.x) / 2;
    d += ` C ${controlX} ${previous.y}, ${controlX} ${current.y}, ${current.x} ${current.y}`;
  }
  return d;
}

function createAreaPath(points: ChartPoint[], baseline: number) {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const point = points[0]!;
    return `M ${point.x} ${baseline} L ${point.x} ${point.y} L ${point.x} ${baseline} Z`;
  }

  const linePath = createSmoothPath(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${linePath} L ${last.x} ${baseline} L ${first.x} ${baseline} Z`;
}

function formatRateValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B/s";

  const units = ["B/s", "KB/s", "MB/s", "GB/s", "TB/s"];
  let amount = value * 1024 * 1024;
  let index = 0;

  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }

  const precision = amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount.toFixed(precision).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")} ${units[index]}`;
}

function resolveRateUnit(maxValue: number) {
  const units = ["B/s", "KB/s", "MB/s", "GB/s", "TB/s"];
  let bytes = Math.max(0, maxValue) * 1024 * 1024;
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) {
    bytes /= 1024;
    index += 1;
  }
  return { unit: units[index]!, divisor: 1024 ** index };
}

function formatRateWithUnit(value: number, unit: { unit: string; divisor: number }) {
  if (!Number.isFinite(value) || value <= 0) return `0 ${unit.unit}`;
  const bytes = value * 1024 * 1024;
  const amount = bytes / unit.divisor;
  const precision = amount >= 100 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount.toFixed(precision).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1")} ${unit.unit}`;
}

function formatTrendTime(value: string | number) {
  if (typeof value === "string") {
    return value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function WorkspaceTrendChart({
  data,
  yMax,
  rxLabel = "RX",
  txLabel = "TX",
}: WorkspaceTrendChartProps) {
  const gradientId = useId().replace(/[:]/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<HoverState | null>(null);
  const maxValue = useMemo(
    () => Math.max(...data.map((point) => Math.max(point.rx, point.tx)), yMax, 0),
    [data, yMax],
  );
  const safeMax = maxValue <= 0 ? 0.1 : maxValue;
  const tickCount = 3;
  const niceMax = niceNumber(safeMax, false) || safeMax;
  const tickStep =
    tickCount > 1
      ? niceNumber(niceMax / (tickCount - 1), true) || niceMax / (tickCount - 1)
      : niceMax;
  const axisMaxValue = tickStep * (tickCount - 1);
  const chartLeft = AXIS_LEFT;
  const chartRight = VIEWBOX_WIDTH - AXIS_RIGHT;
  const chartTop = AXIS_TOP;
  const chartBottom = VIEWBOX_HEIGHT - AXIS_BOTTOM;
  const chartWidth = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;
  const yTicks = [axisMaxValue, axisMaxValue - tickStep, 0];
  const lastDataIndex = Math.max(data.length - 1, 1);
  const midDataIndex = Math.floor((data.length - 1) / 2);
  const xTickIndices =
    data.length > 0 ? Array.from(new Set([0, midDataIndex, data.length - 1])) : [];

  const axisUnit = resolveRateUnit(safeMax);
  const formatTickValue = (value: number) => {
    const raw = formatRateWithUnit(value, axisUnit).replace("/s", "");
    return raw.replace(/(\.\d+)\s/, " ").replace(/(\.\d+)$/, "");
  };

  const { rxPoints, txPoints, rxPath, txPath, rxAreaPath, txAreaPath } = useMemo(() => {
    const mapPoint = (value: number, index: number): ChartPoint => ({
      x: chartLeft + (index / lastDataIndex) * chartWidth,
      y: chartBottom - (value / axisMaxValue) * chartHeight,
    });

    const nextRxPoints = data.map((point, index) => mapPoint(point.rx, index));
    const nextTxPoints = data.map((point, index) => mapPoint(point.tx, index));

    return {
      rxPoints: nextRxPoints,
      txPoints: nextTxPoints,
      rxPath: createSmoothPath(nextRxPoints),
      txPath: createSmoothPath(nextTxPoints),
      rxAreaPath: createAreaPath(nextRxPoints, chartBottom),
      txAreaPath: createAreaPath(nextTxPoints, chartBottom),
    };
  }, [axisMaxValue, chartBottom, chartHeight, chartLeft, chartWidth, data, lastDataIndex]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current || data.length === 0) return;

    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const leftBoundary = (chartLeft / VIEWBOX_WIDTH) * rect.width;
    const rightBoundary = (chartRight / VIEWBOX_WIDTH) * rect.width;
    const localX = clamp(event.clientX - rect.left, leftBoundary, rightBoundary);
    const ratio = (localX - leftBoundary) / Math.max(rightBoundary - leftBoundary, 1);
    const index = clamp(Math.round(ratio * (data.length - 1)), 0, data.length - 1);
    const rxPoint = rxPoints[index];
    const txPoint = txPoints[index];
    if (!rxPoint || !txPoint) return;

    const plotX = (rxPoint.x / VIEWBOX_WIDTH) * rect.width;
    const topY = Math.min(rxPoint.y, txPoint.y);
    const plotY = (topY / VIEWBOX_HEIGHT) * rect.height;

    setHover({
      index,
      x: plotX,
      y: plotY,
      width: rect.width,
      height: rect.height,
    });
  };

  const activeDatum = hover ? data[hover.index] : null;
  const activeRxPoint = hover ? rxPoints[hover.index] : null;
  const activeTxPoint = hover ? txPoints[hover.index] : null;
  const activeX = activeRxPoint?.x ?? null;
  const tooltipLeft = hover ? clamp(hover.x, 62, hover.width - 62) : 0;
  const showTooltipBelow = hover ? hover.y < 42 : false;
  const tooltipTop = hover
    ? showTooltipBelow
      ? clamp(hover.y + 10, 6, hover.height - 6)
      : clamp(hover.y - 10, 6, hover.height - 6)
    : 0;

  return (
    <div
      ref={containerRef}
      className="ws-chart-root"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHover(null)}
    >
      <div className="ws-chart-viewport">
        <svg className="h-full w-full" viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`} preserveAspectRatio="none">
          <defs>
            <linearGradient id={`${gradientId}-rx`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ws-chart-rx-fill)" stopOpacity="0.72" />
              <stop offset="100%" stopColor="var(--ws-chart-rx-fill)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${gradientId}-tx`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ws-chart-tx-fill)" stopOpacity="0.64" />
              <stop offset="100%" stopColor="var(--ws-chart-tx-fill)" stopOpacity="0" />
            </linearGradient>
          </defs>

          <line className="ws-chart-grid" x1={chartLeft} y1={chartTop} x2={chartRight} y2={chartTop} />
          <line
            className="ws-chart-grid-soft"
            x1={chartLeft}
            y1={chartTop + chartHeight / 2}
            x2={chartRight}
            y2={chartTop + chartHeight / 2}
          />
          <line className="ws-chart-grid" x1={chartLeft} y1={chartBottom} x2={chartRight} y2={chartBottom} />

          <line className="ws-chart-axis" x1={chartLeft} y1={chartTop} x2={chartLeft} y2={chartBottom} />
          <line className="ws-chart-axis" x1={chartLeft} y1={chartBottom} x2={chartRight} y2={chartBottom} />

          {yTicks.map((tickValue, index) => {
            const rawY = chartBottom - (tickValue / safeMax) * chartHeight;
            const y = clamp(rawY, chartTop + 6, chartBottom - 2);
            return (
              <text
                key={`y-${index}`}
                className="ws-chart-axis-label"
                x={chartLeft - 4}
                y={y}
                textAnchor="end"
                dominantBaseline={index === 0 ? "hanging" : "middle"}
              >
                {formatTickValue(tickValue)}
              </text>
            );
          })}

          {xTickIndices.map((index) => {
            const point = rxPoints[index];
            const datum = data[index];
            if (!point || !datum) return null;
            const anchor = index === 0 ? "start" : index === data.length - 1 ? "end" : "middle";
            return (
              <g key={`x-${index}`}>
                <line
                  className="ws-chart-axis-tick"
                  x1={point.x}
                  y1={chartBottom}
                  x2={point.x}
                  y2={chartBottom + 2.5}
                />
                <text
                  className="ws-chart-axis-label"
                  x={point.x}
                  y={VIEWBOX_HEIGHT - 4}
                  textAnchor={anchor}
                  dominantBaseline="middle"
                >
                  {formatTrendTime(datum.time)}
                </text>
              </g>
            );
          })}

          {rxAreaPath ? <path d={rxAreaPath} fill={`url(#${gradientId}-rx)`} /> : null}
          {txAreaPath ? <path d={txAreaPath} fill={`url(#${gradientId}-tx)`} /> : null}
          {rxPath ? <path d={rxPath} className="ws-chart-rx-line" /> : null}
          {txPath ? <path d={txPath} className="ws-chart-tx-line" /> : null}

          {activeX !== null ? (
            <line className="ws-chart-focus-line" x1={activeX} y1={chartTop} x2={activeX} y2={chartBottom} />
          ) : null}

          {activeRxPoint ? (
            <circle cx={activeRxPoint.x} cy={activeRxPoint.y} r="2.5" fill="var(--ws-chart-rx)" />
          ) : null}
          {activeTxPoint ? (
            <circle cx={activeTxPoint.x} cy={activeTxPoint.y} r="2.5" fill="var(--ws-chart-tx)" />
          ) : null}
        </svg>
      </div>

      {activeDatum && hover ? (
        <div
          className={`ws-chart-tooltip ${showTooltipBelow ? "ws-chart-tooltip-bottom" : "ws-chart-tooltip-top"}`}
          style={{ left: `${tooltipLeft}px`, top: `${tooltipTop}px` }}
        >
          <div className="ws-text-primary mb-1 font-semibold">{formatTrendTime(activeDatum.time)}</div>
          <div className="ws-chart-legend">
            <span className="ws-chart-dot" style={{ background: "var(--ws-chart-rx)" }} />
            <span>{rxLabel} {formatRateValue(activeDatum.rx)}</span>
          </div>
          <div className="ws-chart-legend">
            <span className="ws-chart-dot" style={{ background: "var(--ws-chart-tx)" }} />
            <span>{txLabel} {formatRateValue(activeDatum.tx)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
