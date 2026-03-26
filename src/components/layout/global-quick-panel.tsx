"use client";

import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { Compass, Sparkles } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";

const GlobalQuickPanelContent = dynamic(
  () => import("./global-quick-panel-content").then((mod) => mod.GlobalQuickPanelContent),
  { ssr: false },
);

const TITLE_BAR_SLOT_ID = "title-bar-global-shortcut-slot";

export function GlobalQuickPanel() {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const customTitleBar = useHostEnvironmentStore(
    (state) => state.environment.hostCapabilities.customTitleBar,
  );
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );

  const titleBarSlot = useSyncExternalStore(
    (onStoreChange) => {
      if (!hydrated || !customTitleBar || typeof document === "undefined") {
        return () => undefined;
      }

      const hasSlot = () => document.getElementById(TITLE_BAR_SLOT_ID) !== null;
      if (hasSlot()) {
        return () => undefined;
      }

      let frameId: number | null = null;
      const observer = new MutationObserver(() => {
        onStoreChange();
        if (hasSlot()) {
          observer.disconnect();
        }
      });

      frameId = window.requestAnimationFrame(() => {
        onStoreChange();
        if (hasSlot()) {
          observer.disconnect();
          frameId = null;
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });

      return () => {
        if (frameId !== null) {
          window.cancelAnimationFrame(frameId);
          frameId = null;
        }
        observer.disconnect();
      };
    },
    () => {
      if (!hydrated || !customTitleBar || typeof document === "undefined") {
        return null;
      }
      return document.getElementById(TITLE_BAR_SLOT_ID);
    },
    () => null,
  );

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
      {titleBarSlot
        ? createPortal(triggerButton, titleBarSlot)
        : !customTitleBar && hydrated
          ? (
            <div className="pointer-events-none fixed right-4 top-4 z-30">
              {triggerButton}
            </div>
          )
          : null}
      {hydrated && open ? (
        <GlobalQuickPanelContent open={open} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
