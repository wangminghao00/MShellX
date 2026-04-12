"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { cn } from "@utils/cn";

type NotifyType = "default" | "success" | "error" | "info" | "warning";

type NotifyOptions = {
  duration?: number;
};

type NotifyRecord = {
  id: string;
  type: NotifyType;
  message: ReactNode;
  duration: number;
  closing: boolean;
};

type NotifyInput = ReactNode;
type Listener = (records: NotifyRecord[]) => void;

const DEFAULT_DURATION_MS = 4000;
const EXIT_DURATION_MS = 180;
const store = new Map<string, NotifyRecord>();
const dismissTimers = new Map<string, number>();
const removeTimers = new Map<string, number>();
const listeners = new Set<Listener>();

function emit() {
  const records = Array.from(store.values());
  for (const listener of listeners) {
    listener(records);
  }
}

function normalizeDuration(duration?: number) {
  if (typeof duration !== "number" || !Number.isFinite(duration)) {
    return DEFAULT_DURATION_MS;
  }
  return Math.max(0, duration);
}

function queueRemoval(id: string) {
  const existingRemove = removeTimers.get(id);
  if (existingRemove) {
    window.clearTimeout(existingRemove);
  }
  const timer = window.setTimeout(() => {
    removeTimers.delete(id);
    const current = store.get(id);
    if (!current || !current.closing) {
      return;
    }
    store.delete(id);
    emit();
  }, EXIT_DURATION_MS);
  removeTimers.set(id, timer);
}

function dismissToast(id?: string) {
  const ids = id ? [id] : Array.from(store.keys());
  for (const toastId of ids) {
    const record = store.get(toastId);
    if (!record || record.closing) {
      continue;
    }
    const timer = dismissTimers.get(toastId);
    if (timer) {
      window.clearTimeout(timer);
      dismissTimers.delete(toastId);
    }
    store.set(toastId, { ...record, closing: true });
    queueRemoval(toastId);
  }
  emit();
}

function pushToast(type: NotifyType, message: NotifyInput, options?: NotifyOptions) {
  const id = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const record: NotifyRecord = {
    id,
    type,
    message,
    duration: normalizeDuration(options?.duration),
    closing: false,
  };
  store.set(id, record);
  emit();

  if (record.duration > 0) {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, record.duration);
    dismissTimers.set(id, timer);
  }

  return id;
}

type ToastFn = ((message: NotifyInput, options?: NotifyOptions) => string) & {
  success: (message: NotifyInput, options?: NotifyOptions) => string;
  error: (message: NotifyInput, options?: NotifyOptions) => string;
  info: (message: NotifyInput, options?: NotifyOptions) => string;
  warning: (message: NotifyInput, options?: NotifyOptions) => string;
  message: (message: NotifyInput, options?: NotifyOptions) => string;
  dismiss: (id?: string) => void;
};

const baseToast = ((message: NotifyInput, options?: NotifyOptions) =>
  pushToast("default", message, options)) as ToastFn;

baseToast.success = (message, options) => pushToast("success", message, options);
baseToast.error = (message, options) => pushToast("error", message, options);
baseToast.info = (message, options) => pushToast("info", message, options);
baseToast.warning = (message, options) => pushToast("warning", message, options);
baseToast.message = (message, options) => pushToast("default", message, options);
baseToast.dismiss = (id?: string) => {
  dismissToast(id);
};

export const toast = baseToast;

function useNotifyRecords() {
  const [records, setRecords] = useState<NotifyRecord[]>([]);

  useEffect(() => {
    const listener: Listener = (next) => {
      setRecords(next);
    };
    listeners.add(listener);
    listener(Array.from(store.values()));
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return records;
}

function getToastTone(type: NotifyType) {
  switch (type) {
    case "success":
      return {
        icon: CheckCircle2,
        iconClass: "text-[color:var(--theme-success)]",
      };
    case "error":
      return {
        icon: AlertCircle,
        iconClass: "text-[color:var(--theme-error)]",
      };
    case "warning":
      return {
        icon: AlertTriangle,
        iconClass: "text-[color:color-mix(in_srgb,var(--theme-warning,#d97706)_90%,transparent)]",
      };
    case "info":
      return {
        icon: Info,
        iconClass: "text-[color:var(--theme-accent-primary)]",
      };
    default:
      return {
        icon: Info,
        iconClass: "text-[color:var(--theme-text-secondary)]",
      };
  }
}

export function NotifyHost() {
  const { t } = useI18n();
  const records = useNotifyRecords();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => {
      setMounted(false);
    };
  }, []);

  const rendered = useMemo(
    () => (
      <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3rem)] z-[110] flex flex-col items-center gap-2 px-3">
        {records.map((record) => {
          const tone = getToastTone(record.type);
          const Icon = tone.icon;
          return (
            <div
              key={record.id}
              className={cn(
                "pointer-events-auto w-full max-w-xl rounded-xl border bg-[color:var(--theme-bg-primary)] px-3 py-2 shadow-[0_12px_28px_color-mix(in_srgb,var(--theme-shadow-color)_18%,transparent)] transition-all duration-150",
                "border-[color:color-mix(in_srgb,var(--theme-border-primary)_88%,transparent)]",
                record.closing ? "translate-y-[-6px] opacity-0" : "translate-y-0 opacity-100",
              )}
              role="status"
              aria-live="polite"
            >
              <div className="flex items-start gap-2">
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone.iconClass)} />
                <div className="min-w-0 flex-1 text-sm text-[var(--theme-text-primary)]">{record.message}</div>
                <button
                  type="button"
                  onClick={() => dismissToast(record.id)}
                  className="rounded-md p-1 text-[var(--theme-text-tertiary)] transition-colors hover:text-[var(--theme-text-primary)]"
                  aria-label={t("common.dismissNotification")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    ),
    [records],
  );

  if (!mounted) {
    return null;
  }

  return createPortal(rendered, document.body);
}

export { NotifyHost as Toaster };
