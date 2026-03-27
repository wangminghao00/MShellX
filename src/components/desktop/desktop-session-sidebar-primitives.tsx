"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@utils/cn";
import type { SidebarInfoRow, StatusTone } from "./desktop-session-sidebar-types";

export function formatBytes(value: number) {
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

export function formatLatency(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0.0 ms";
  return `${value.toFixed(1)} ms`;
}

export function formatHeartbeat(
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

export function formatWorkerId(value: string | null | undefined) {
  if (!value) return "--";
  return value.length <= 18 ? value : `${value.slice(0, 8)}...${value.slice(-6)}`;
}

export function formatJsonBlock(value: Record<string, unknown> | null | undefined) {
  if (!value || Object.keys(value).length === 0) {
    return "{}";
  }
  return JSON.stringify(value, null, 2);
}

export function formatJsonLogLines(value: Record<string, unknown> | null | undefined) {
  return formatJsonBlock(value).split("\n");
}

export function formatSurface(width: number, height: number) {
  if (!width || !height) {
    return "--";
  }
  return `${width} x ${height}`;
}

export function resolveStateTone(value: string | null | undefined): StatusTone {
  switch ((value ?? "").trim().toLowerCase()) {
    case "ready":
    case "connected":
    case "running":
    case "open":
    case "healthy":
    case "attached":
      return "good";
    case "starting":
    case "degraded":
    case "restarting":
    case "reconnecting":
    case "recovering":
    case "pending":
      return "warn";
    case "error":
    case "stopped":
    case "closed":
    case "detached":
      return "danger";
    default:
      return "neutral";
  }
}

function getToneClasses(tone: StatusTone) {
  switch (tone) {
    case "good":
      return "border-[color:color-mix(in_srgb,rgba(16,185,129,0.32)_72%,var(--theme-border-primary)_28%)] bg-[color:color-mix(in_srgb,rgba(16,185,129,0.12)_62%,var(--theme-bg-secondary)_38%)] text-emerald-100";
    case "warn":
      return "border-[color:color-mix(in_srgb,rgba(245,158,11,0.34)_72%,var(--theme-border-primary)_28%)] bg-[color:color-mix(in_srgb,rgba(245,158,11,0.12)_64%,var(--theme-bg-secondary)_36%)] text-amber-100";
    case "danger":
      return "border-[color:color-mix(in_srgb,rgba(244,63,94,0.32)_72%,var(--theme-border-primary)_28%)] bg-[color:color-mix(in_srgb,rgba(244,63,94,0.12)_64%,var(--theme-bg-secondary)_36%)] text-rose-100";
    default:
      return "border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_84%,transparent)] text-[color:var(--theme-text-primary)]";
  }
}

export function SidebarSection({
  title,
  icon: Icon,
  singleCard,
  children,
}: {
  title: string;
  icon: LucideIcon;
  singleCard: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        singleCard
          ? "border-b border-[color:color-mix(in_srgb,var(--theme-border-primary)_82%,transparent)] pb-5 last:border-b-0 last:pb-0"
          : "rounded-3xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,transparent)] p-4",
      )}
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-[color:var(--theme-text-primary)]">
        <Icon className="h-4 w-4" />
        <span>{title}</span>
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function PanelFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] p-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SubsectionTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        {title}
      </div>
      {description ? (
        <div className="mt-1 text-xs leading-5 text-[color:var(--theme-text-secondary)]">
          {description}
        </div>
      ) : null}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  tone = "neutral",
  className,
  valueClassName,
}: {
  label: string;
  value: ReactNode;
  tone?: StatusTone;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border px-3 py-3 shadow-[0_8px_16px_color-mix(in_srgb,var(--theme-shadow-color)_6%,transparent)]",
        getToneClasses(tone),
        className,
      )}
    >
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        {label}
      </div>
      <div
        className={cn(
          "mt-2 text-sm font-semibold leading-6 text-[color:var(--theme-text-primary)]",
          valueClassName,
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function InfoTable({ rows }: { rows: SidebarInfoRow[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[color:var(--theme-border-primary)]">
      {rows.map((row, index) => (
        <div
          key={`${row.label}-${index}`}
          className={cn(
            "grid gap-1.5 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start",
            index === 0 ? "" : "border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_78%,transparent)]",
          )}
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
            {row.label}
          </div>
          <div
            className={cn(
              "min-w-0 text-sm leading-5 text-[color:var(--theme-text-primary)] sm:text-right",
              row.monospace ? "font-mono text-[12px]" : "",
              row.breakAll ? "break-all whitespace-pre-wrap" : "",
              row.tone ? getToneClasses(row.tone) : "",
              row.tone ? "rounded-xl px-2.5 py-1 sm:justify-self-end" : "",
            )}
          >
            {row.value}
          </div>
        </div>
      ))}
    </div>
  );
}

export function CodeBlock({
  title,
  lines,
}: {
  title: string;
  lines: string[];
}) {
  return (
    <div className="rounded-2xl border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_76%,transparent)] p-3">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        {title}
      </div>
      <div className="mt-2 space-y-1 font-mono text-[12px] leading-5 text-[color:var(--theme-text-secondary)]">
        {lines.map((line, index) => (
          <div key={`${title}-${index}`} className="whitespace-pre-wrap break-all">
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}
