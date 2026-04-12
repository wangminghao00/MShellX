"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  AlarmClock,
  CircleHelp,
  FolderTree,
  Home,
  Settings,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@utils/cn";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";

type QuickLink = {
  path: string;
  label: string;
  desc: string;
  icon: LucideIcon;
};

type GlobalQuickPanelContentProps = {
  open: boolean;
  onClose: () => void;
};

export function GlobalQuickPanelContent({
  open,
  onClose,
}: GlobalQuickPanelContentProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const taskRouteLabel = t("quickPanel.tasksLabel");
  const taskRouteDesc = t("quickPanel.tasksDesc");

  const quickLinks: QuickLink[] = [
    { path: "/", label: t("nav.home"), desc: t("quickPanel.homeDesc"), icon: Home },
    {
      path: "/workspace",
      label: t("nav.workspace"),
      desc: t("quickPanel.workspaceDesc"),
      icon: Terminal,
    },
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
      path: "/settings/help",
      label: t("quickPanel.routeHelp"),
      desc: t("quickPanel.helpDesc"),
      icon: CircleHelp,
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
    "/settings/help": t("quickPanel.routeHelp"),
    "/tasks": taskRouteLabel,
  };

  const currentRouteLabel =
    routeLabels[pathname] ??
    (pathname.startsWith("/settings/help")
      ? t("quickPanel.routeHelp")
      : pathname.startsWith("/settings")
      ? t("quickPanel.routeSettings")
      : pathname.startsWith("/connections")
        ? t("quickPanel.routeConnections")
        : pathname.startsWith("/workspace")
          ? t("quickPanel.routeWorkspace")
          : pathname.startsWith("/tasks")
            ? taskRouteLabel
            : t("quickPanel.routeOther"));

  return (
    <>
      {open ? (
        <div
          onClick={onClose}
          className="pointer-events-auto fixed inset-0 z-50 bg-transparent"
        />
      ) : null}

      {open ? (
        <section
          className={cn(
            "pointer-events-auto fixed right-4 top-12 z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] p-4 transition-[opacity,transform] duration-150",
            lowPerfMode ? "shadow-none" : "shadow-lg backdrop-blur-xl",
          )}
        >
          <p className="mb-3 text-xs text-[color:var(--theme-text-secondary)]">
            {t("quickPanel.desc")}
          </p>

          <div className="grid grid-cols-2 gap-2">
            {quickLinks.map((link, index) => {
              const Icon = link.icon;
              const isActive = pathname === link.path;
              const buttonClassName = cn(
                "rounded-xl border p-2 text-left transition-all",
                isActive
                  ? "border-[color:var(--theme-accent-primary)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,transparent)] text-[color:var(--theme-accent-primary)]"
                  : "border-[color:var(--theme-border)] bg-[color:var(--theme-bg-tertiary)] text-[color:var(--theme-text-primary)] hover:border-[color:var(--theme-accent-secondary)] hover:bg-[color:var(--theme-bg-primary)]",
              );

              if (lowPerfMode) {
                return (
                  <button
                    key={link.path}
                    type="button"
                    onClick={() => {
                      router.push(link.path);
                      onClose();
                    }}
                    className={buttonClassName}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{link.label}</span>
                    </div>
                    <p className="text-[0.6875rem] text-[color:var(--theme-text-secondary)]">
                      {link.desc}
                    </p>
                  </button>
                );
              }

              return (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => {
                    router.push(link.path);
                    onClose();
                  }}
                  className={cn(buttonClassName, "motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]")}
                  style={{ transitionDelay: `${index * 40}ms` }}
                >
                  <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{link.label}</span>
                  </div>
                  <p className="text-[0.6875rem] text-[color:var(--theme-text-secondary)]">
                    {link.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-3 rounded-lg border border-[color:var(--theme-border)] bg-[color:var(--theme-bg-tertiary)] px-3 py-2 text-xs font-semibold text-[color:var(--theme-text-primary)]">
            {t("quickPanel.currentPage")}: {currentRouteLabel}
          </div>
        </section>
      ) : null}
    </>
  );
}
