"use client";

import { createPortal } from "react-dom";
import { type ComponentType, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlarmClock,
  Compass,
  FolderTree,
  Home,
  Settings,
  Sparkles,
  Terminal,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import { useAnimationConfig } from "@hooks/app/use-animation-config";
import { useConfigStore } from "@stores/config/use-config-store";

type QuickLink = {
  path: string;
  label: string;
  desc: string;
  icon: ComponentType<{ className?: string }>;
};

export function GlobalQuickPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { t, isEnglish } = useI18n();
  const { duration, ease } = useAnimationConfig();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const taskRouteLabel = isEnglish ? "Tasks" : "定时任务";
  const taskRouteDesc = isEnglish ? "Manage scheduled tasks" : "管理定时任务";

  const quickLinks: QuickLink[] = [
    { path: "/", label: t("nav.home"), desc: t("quickPanel.homeDesc"), icon: Home },
    { path: "/workspace", label: t("nav.workspace"), desc: t("quickPanel.workspaceDesc"), icon: Terminal },
    {
      path: "/connections",
      label: t("quickPanel.routeConnections"),
      desc: t("quickPanel.connectionsDesc"),
      icon: FolderTree,
    },
    {
      path: "/settings",
      label: t("quickPanel.routeSettings"),
      desc: t("quickPanel.settingsDesc"),
      icon: Settings,
    },
    {
      path: "/tasks",
      label: taskRouteLabel,
      desc: taskRouteDesc,
      icon: AlarmClock,
    },
  ];

  const routeLabels: Record<string, string> = {
    "/": t("quickPanel.routeHome"),
    "/workspace": t("quickPanel.routeWorkspace"),
    "/connections": t("quickPanel.routeConnections"),
    "/settings": t("quickPanel.routeSettings"),
    "/tasks": taskRouteLabel,
  };

  const currentRouteLabel =
    routeLabels[pathname] ??
    (pathname.startsWith("/settings")
      ? t("quickPanel.routeSettings")
      : pathname.startsWith("/connections")
        ? t("quickPanel.routeConnections")
        : pathname.startsWith("/workspace")
          ? t("quickPanel.routeWorkspace")
          : pathname.startsWith("/tasks")
            ? taskRouteLabel
            : t("quickPanel.routeOther"));

  const titleBarSlot =
    hydrated && typeof document !== "undefined"
      ? document.getElementById("title-bar-global-shortcut-slot")
      : null;

  const triggerButton = lowPerfMode ? (
    <button
      data-no-window-drag
      type="button"
      onClick={() => setOpen((prev) => !prev)}
      className="pointer-events-auto relative z-10 inline-flex items-center gap-1.5 rounded-full border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--theme-text-primary)] transition-all hover:border-[color:var(--theme-accent-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
      aria-expanded={open}
      aria-label={open ? t("quickPanel.closeAria") : t("quickPanel.openAria")}
    >
      <Compass className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)]" />
      <span>{open ? t("quickPanel.collapse") : t("quickPanel.expand")}</span>
    </button>
  ) : (
    <motion.button
      data-no-window-drag
      type="button"
      onClick={() => setOpen((prev) => !prev)}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.98 }}
      className="pointer-events-auto relative z-10 group inline-flex items-center gap-1.5 rounded-full border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--theme-text-primary)] shadow-lg backdrop-blur-xl transition-all hover:border-[color:var(--theme-accent-primary)] hover:bg-[color:var(--theme-bg-tertiary)]"
      aria-expanded={open}
      aria-label={open ? t("quickPanel.closeAria") : t("quickPanel.openAria")}
    >
      <Compass className="h-3.5 w-3.5 text-[color:var(--theme-accent-primary)] transition-transform group-hover:scale-110" />
      <span>{open ? t("quickPanel.collapse") : t("quickPanel.expand")}</span>
      <Sparkles className="h-3 w-3 text-[color:var(--theme-accent-secondary)]" />
    </motion.button>
  );

  return (
    <>
      {titleBarSlot ? createPortal(triggerButton, titleBarSlot) : null}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setOpen(false)}
            className="pointer-events-auto fixed inset-0 z-50 bg-transparent"
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration, ease }}
            className={cn(
              "pointer-events-auto fixed right-4 top-12 z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] p-4",
              lowPerfMode ? "shadow-none" : "shadow-lg backdrop-blur-xl",
            )}
          >
            <p className="mb-3 text-xs text-[color:var(--theme-text-secondary)]">{t("quickPanel.desc")}</p>

            <div className="grid grid-cols-2 gap-2">
              {quickLinks.map((link, index) => {
                const Icon = link.icon;
                const isActive = pathname === link.path;
                const buttonClassName = cn(
                  "rounded-xl border p-2 text-left transition-all",
                  isActive
                    ? "border-[color:var(--theme-accent-primary)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] text-[color:var(--theme-accent-primary)]"
                    : "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-tertiary)] text-[color:var(--theme-text-primary)] hover:border-[color:var(--theme-accent-secondary)] hover:bg-[color:var(--theme-bg-primary)]"
                );
                if (lowPerfMode) {
                  return (
                    <button
                      key={link.path}
                      type="button"
                      onClick={() => {
                        router.push(link.path);
                        setOpen(false);
                      }}
                      className={buttonClassName}
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{link.label}</span>
                      </div>
                      <p className="text-[0.6875rem] text-[color:var(--theme-text-secondary)]">{link.desc}</p>
                    </button>
                  );
                }
                return (
                  <motion.button
                    key={link.path}
                    type="button"
                    onClick={() => {
                      router.push(link.path);
                      setOpen(false);
                    }}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration, ease, delay: index * 0.05 }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    className={buttonClassName}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{link.label}</span>
                    </div>
                    <p className="text-[0.6875rem] text-[color:var(--theme-text-secondary)]">{link.desc}</p>
                  </motion.button>
                );
              })}
            </div>

            <div className="mt-3 rounded-lg border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-tertiary)] px-3 py-2 text-xs font-semibold text-[color:var(--theme-text-primary)]">
              {t("quickPanel.currentPage")}: {currentRouteLabel}
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
