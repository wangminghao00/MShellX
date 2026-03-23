"use client";

import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Compass, Sparkles } from "lucide-react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";

const GlobalQuickPanelContent = lazy(
  () =>
    import("./global-quick-panel-content").then((mod) => ({
      default: mod.GlobalQuickPanelContent,
    })),
);

export function GlobalQuickPanel() {
  const [open, setOpen] = useState(false);
  const [titleBarSlot, setTitleBarSlot] = useState<HTMLElement | null>(null);
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!hydrated || typeof document === "undefined") {
      setTitleBarSlot(null);
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      setTitleBarSlot(
        document.getElementById("title-bar-global-shortcut-slot"),
      );
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [hydrated]);

  const triggerButton = (
    <button
      data-no-window-drag
      type="button"
      onClick={() => setOpen((prev) => !prev)}
      className={
        lowPerfMode
          ? "pointer-events-auto relative z-10 inline-flex items-center gap-1.5 rounded-full border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--theme-text-primary)] transition-all hover:border-[color:var(--theme-accent-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
          : "pointer-events-auto relative z-10 inline-flex items-center gap-1.5 rounded-full border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--theme-text-primary)] shadow-lg backdrop-blur-xl transition-all hover:border-[color:var(--theme-accent-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
      }
      aria-expanded={open}
      aria-label={open ? t("quickPanel.closeAria") : t("quickPanel.openAria")}
    >
      <Compass className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" />
      <span>{open ? t("quickPanel.collapse") : t("quickPanel.expand")}</span>
      {lowPerfMode ? null : (
        <Sparkles className="h-3 w-3 text-[color:var(--theme-accent-secondary)]" />
      )}
    </button>
  );

  return (
    <>
      {titleBarSlot ? createPortal(triggerButton, titleBarSlot) : null}
      {hydrated && open ? (
        <Suspense fallback={null}>
          <GlobalQuickPanelContent open={open} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

