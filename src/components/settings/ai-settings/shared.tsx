"use client";

import type { MouseEventHandler, ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Input } from "@components/ui/input";
import type { TranslateFn } from "@i18n/messages";
import { cn } from "@utils/cn";

export type NoticeState = {
  tone: "success" | "error";
  message: string;
};

export type TargetOption = {
  value: string;
  label: string;
};

export const SELECT_NONE = "__none__";
export const AI_SETTINGS_SELECT_TRIGGER_CLASSNAME =
  "h-10 rounded-xl bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-border-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)]";

export function toErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function requireNonEmpty(value: string, label: string, t: TranslateFn) {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(t("aiSettings.validationRequired", { label }));
  }
  return normalized;
}

export function parseIntegerField(
  value: string,
  label: string,
  t: TranslateFn,
  minimum = 0,
) {
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < minimum) {
    throw new Error(t("aiSettings.validationIntegerMin", { label, minimum }));
  }
  return parsed;
}

export function parseJsonObject(value: string, label: string, t: TranslateFn) {
  const raw = value.trim();
  if (!raw) {
    return {};
  }

  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(t("aiSettings.validationJsonObject", { label }));
  }

  return parsed as Record<string, unknown>;
}

export function normalizeOptionalString(value: string) {
  const normalized = value.trim();
  return normalized ? normalized : null;
}

export function stringifyJson(value: Record<string, unknown>) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return "{}";
  }
}

export function AiSettingsFormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-xs">
      <span className="font-medium text-[var(--theme-text-primary)]">{label}</span>
      {children}
      {hint ? (
        <span className="text-[11px] leading-5 text-[var(--theme-text-secondary)]">{hint}</span>
      ) : null}
    </label>
  );
}

export function AiSettingsReadonlyField({
  label,
  value,
  hint,
  monospace = false,
}: {
  label: string;
  value: string;
  hint?: string;
  monospace?: boolean;
}) {
  return (
    <AiSettingsFormField label={label} hint={hint}>
      <Input
        value={value}
        readOnly
        className={cn(monospace ? "font-mono text-[12px]" : "")}
      />
    </AiSettingsFormField>
  );
}

export function AiSettingsFormSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid gap-4 border-t border-[color:color-mix(in_srgb,var(--theme-border-primary)_68%,transparent)] pt-4 first:border-t-0 first:pt-0",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[var(--theme-text-primary)]">{title}</div>
          {description ? (
            <div className="mt-1 text-xs leading-5 text-[var(--theme-text-secondary)]">
              {description}
            </div>
          ) : null}
        </div>
      </div>
      <div>{children}</div>
    </section>
  );
}

export function AiSettingsInlineNote({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning" | "error" | "success";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-[18px] border px-3 py-3 text-xs leading-6 shadow-[inset_0_1px_0_color-mix(in_srgb,white_10%,transparent)]",
        tone === "success"
          ? "border-[color:color-mix(in_srgb,var(--theme-success)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_8%,transparent)] text-[var(--theme-text-primary)]"
          : tone === "error"
          ? "border-[color:color-mix(in_srgb,var(--theme-error)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_8%,transparent)] text-[var(--theme-text-primary)]"
          : tone === "warning"
            ? "border-[color:color-mix(in_srgb,var(--theme-warning)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_8%,transparent)] text-[var(--theme-text-primary)]"
            : "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_6%,transparent)] text-[var(--theme-text-primary)]",
      )}
    >
      {children}
    </div>
  );
}

export function AiSettingsRecordCard({
  active = false,
  title,
  subtitle,
  meta,
  badge,
  actions,
  align = "start",
  className,
  onSelect,
  onContextMenu,
}: {
  active?: boolean;
  title: string;
  subtitle?: string;
  meta?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  align?: "start" | "center";
  className?: string;
  onSelect: () => void;
  onContextMenu?: MouseEventHandler<HTMLElement>;
}) {
  return (
    <div
      onContextMenu={onContextMenu}
      className={cn(
        "app-interactive-surface rounded-[18px] border px-3 py-3 transition-all duration-200",
        active
          ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,var(--theme-border-primary)_70%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_7%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)]"
          : "border-[color:transparent] bg-transparent hover:border-[color:color-mix(in_srgb,var(--theme-border-primary)_74%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_44%,transparent)]",
        className,
      )}
    >
      <div
        className={cn(
          "flex justify-between gap-3",
          align === "center" ? "items-center" : "items-start",
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          onContextMenu={onContextMenu}
          className="min-w-0 flex-1 text-left"
        >
          <div className="truncate text-sm font-medium text-[var(--theme-text-primary)]">
            {title}
          </div>
          {subtitle ? (
            <div className="mt-1 text-[11px] leading-5 text-[var(--theme-text-secondary)]">
              {subtitle}
            </div>
          ) : null}
          {meta ? (
            <div className="mt-1 break-all text-[11px] leading-5 text-[var(--theme-text-secondary)]">
              {meta}
            </div>
          ) : null}
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {badge}
          {actions}
        </div>
      </div>
    </div>
  );
}

export function AiSettingsEmptyState({ label }: { label: string }) {
  return (
    <div className="rounded-[18px] border border-dashed border-[color:color-mix(in_srgb,var(--theme-border-primary)_74%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_36%,transparent)] px-3 py-6 text-center text-[11px] leading-5 text-[var(--theme-text-secondary)]">
      {label}
    </div>
  );
}

export function AiSettingsListPane({
  title,
  summary,
  actionLabel,
  actionDisabled,
  empty,
  emptyLabel,
  onAction,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  summary: string;
  actionLabel: string;
  actionDisabled?: boolean;
  empty: boolean;
  emptyLabel: string;
  onAction: () => void;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "flex flex-col rounded-[22px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-secondary)_68%,transparent),color-mix(in_srgb,var(--theme-bg-primary)_48%,transparent))] px-3.5 py-3.5 shadow-[0_10px_22px_color-mix(in_srgb,var(--theme-shadow-color)_4%,transparent)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[var(--theme-text-primary)]">{title}</div>
          <div className="mt-1 text-[11px] leading-5 text-[var(--theme-text-secondary)]">
            {summary}
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-8 rounded-2xl px-3 text-[11px]"
          disabled={actionDisabled}
          onClick={onAction}
        >
          <Plus className="h-3.5 w-3.5" />
          {actionLabel}
        </Button>
      </div>

      <div className={cn("mt-3 grid gap-1.5 text-xs", bodyClassName)}>
        {children}
        {empty ? <AiSettingsEmptyState label={emptyLabel} /> : null}
      </div>
    </section>
  );
}

export function AiSettingsEditorDialog({
  open,
  onOpenChange,
  title,
  description,
  hideHeader = false,
  children,
  footer,
  sizeClassName,
  bodyClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  hideHeader?: boolean;
  children: ReactNode;
  footer: ReactNode;
  sizeClassName?: string;
  bodyClassName?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className={cn(
          "app-surface-overlay flex h-[min(760px,calc(100vh-2.5rem))] max-h-[calc(100vh-2.5rem)] !w-[calc(100vw-1.5rem)] !max-w-[980px] flex-col overflow-hidden rounded-[28px] border border-[color:color-mix(in_srgb,var(--theme-border-primary)_74%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_90%,transparent)] p-0 text-[var(--theme-text-primary)] sm:h-[min(760px,calc(100vh-4rem))] sm:max-h-[calc(100vh-4rem)] sm:!w-[calc(100vw-4rem)] xl:h-[min(720px,calc(100vh-5rem))] xl:max-h-[calc(100vh-5rem)]",
          sizeClassName,
        )}
        style={{
          boxShadow:
            "0 18px 40px color-mix(in srgb, var(--theme-shadow-color) 12%, transparent)",
        }}
      >
        {hideHeader ? (
          <div className="sr-only">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </div>
        ) : (
          <div className="px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
            <DialogTitle className="text-[18px] font-semibold leading-6 text-[var(--theme-text-primary)]">
              {title}
            </DialogTitle>
            {description ? (
              <DialogDescription className="mt-1 text-sm leading-6 text-[var(--theme-text-secondary)]">
                {description}
              </DialogDescription>
            ) : null}
          </div>
        )}

        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5",
            bodyClassName,
          )}
        >
          {children}
        </div>

        <div className="px-4 pb-4 pt-0 sm:px-5 sm:pb-5">
          {footer}
        </div>
      </DialogContent>
    </Dialog>
  );
}
