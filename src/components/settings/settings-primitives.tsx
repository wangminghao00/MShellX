"use client";

import { Check } from "lucide-react";
import { cn } from "@utils/cn";

export function SettingsPane({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-surface-card rounded-[18px] p-3">
      {children}
    </div>
  );
}

export function SettingsGroup({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div>
        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">{title}</div>
        {subtitle ? <div className="mt-0.5 text-[12px] text-[color:var(--theme-text-secondary)]">{subtitle}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function SettingsChoice({
  active,
  label,
  description,
  onClick,
  accent,
}: {
  active: boolean;
  label: string;
  description?: string;
  onClick: () => void;
  accent?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "app-interactive-surface flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all duration-200",
        active
          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_32%,var(--theme-border-primary)_68%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
          : "app-surface-dense border-[color:var(--theme-border-primary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
      )}
    >
      {accent ? <div className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} /> : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-[color:var(--theme-text-primary)]">{label}</div>
        {description ? <div className="mt-0.5 truncate text-[11px] text-[color:var(--theme-text-secondary)]">{description}</div> : null}
      </div>
      {active ? <Check className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" strokeWidth={2.5} /> : null}
    </button>
  );
}

export function SettingsToggle({
  label,
  description,
  value,
  onToggle,
}: {
  label: string;
  description?: string;
  value: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="app-interactive-surface app-surface-dense flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-[color:var(--theme-text-primary)]">{label}</div>
        {description ? <div className="mt-0.5 truncate text-[11px] text-[color:var(--theme-text-secondary)]">{description}</div> : null}
      </div>
      <span className={cn(
        "rounded-full border px-2 py-0.5 text-[11px]",
        value
          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_45%,transparent)] bg-[color:var(--theme-accent-primary)] text-[color:var(--theme-bg-primary)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_20%,transparent)]"
          : "app-surface-dense border-[color:var(--theme-border-primary)] text-[color:var(--theme-text-secondary)]"
      )}>{value ? "On" : "Off"}</span>
    </button>
  );
}

export function SettingsSlider({
  label,
  valueLabel,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="app-surface-dense rounded-xl px-3 py-2.5">
      <div className="mb-2 flex items-center justify-between text-[13px] text-[color:var(--theme-text-primary)]">
        <span>{label}</span>
        <span>{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] accent-[color:var(--theme-accent-primary)]"
      />
    </div>
  );
}

export function SettingsInfoList({
  items,
}: {
  items: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="app-surface-dense rounded-xl">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            "flex items-center justify-between gap-3 px-3 py-2.5 text-[12px]",
            index !== items.length - 1
              ? "border-b border-[color:var(--theme-border-primary)]"
              : ""
          )}
        >
          <span className="text-[color:var(--theme-text-secondary)]">{item.label}</span>
          <span className="text-[color:var(--theme-text-primary)]">{item.value}</span>
        </div>
      ))}
    </div>
  );
}
