"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Activity, Bot, Cloud, HelpCircle, Palette, RefreshCw, Settings2, TerminalSquare } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@utils/cn";
import { toast } from "sonner";
import { useTransition } from "@hooks/app/use-animation-config";
import { useI18n } from "@hooks/app/use-i18n";
export type SettingsSection =
  | "system"
  | "theme"
  | "monitor"
  | "ai"
  | "terminal"
  | "help"
  | "cloud-sync"
  | "updates";

type SectionItem = {
  key: SettingsSection;
  icon: LucideIcon;
  path?: string;
};

const sectionItems: SectionItem[] = [
  { key: "system", icon: Settings2, path: "/settings/system" },
  { key: "theme", icon: Palette, path: "/settings/theme" },
  { key: "monitor", icon: Activity, path: "/settings/monitor" },
  { key: "ai", icon: Bot, path: "/settings/ai" },
  { key: "terminal", icon: TerminalSquare, path: "/settings/terminal" },
  { key: "help", icon: HelpCircle, path: "/settings/help" },
  { key: "cloud-sync", icon: Cloud, path: "/settings/cloud-sync" },
  { key: "updates", icon: RefreshCw, path: "/settings/updates" },
];

export function SettingsShell({
  children,
  activeSection,
}: {
  children: ReactNode;
  activeSection?: SettingsSection | null;
}) {
  const router = useRouter();
  const { t, isEnglish } = useI18n();
  const sidebarTransition = useTransition();
  const contentTransition = useTransition({ delay: 0.04 });

  const getSectionText = (section: SettingsSection) => {
    switch (section) {
      case "system":
        return { label: t("settings.sectionSystem"), desc: t("settings.sectionSystemDesc") };
      case "theme":
        return { label: t("settings.sectionTheme"), desc: t("settings.sectionThemeDesc") };
      case "monitor":
        return {
          label: t("settings.sectionMonitor"),
          desc: t("settings.sectionMonitorDesc"),
        };
      case "terminal":
        return {
          label: isEnglish ? "Terminal" : "终端",
          desc: isEnglish ? "Mouse, hotkeys and terminal style" : "鼠标、快捷键与终端样式",
        };
      case "ai":
        return {
          label: isEnglish ? "AI Assistant" : "AI 助手",
          desc: isEnglish ? "Model, agent and skills configuration" : "模型、Agent 与技能配置",
        };
      case "help":
        return { label: t("settings.sectionHelp"), desc: t("settings.sectionHelpDesc") };
      case "cloud-sync":
        return { label: t("settings.sectionCloud"), desc: t("settings.sectionCloudDesc") };
      case "updates":
        return { label: t("settings.sectionUpdate"), desc: t("settings.sectionUpdateDesc") };
      default:
        return { label: "", desc: "" };
    }
  };

  const handleSectionClick = (item: SectionItem) => {
    const sectionText = getSectionText(item.key);
    if (item.path) {
      router.push(item.path);
      return;
    }
    toast.info(t("settings.inDev", { name: sectionText.label }));
  };

  return (
    <div className="h-full overflow-hidden bg-transparent px-4 py-3 md:px-5 md:py-4">
      <div className="mx-auto flex h-full max-w-[1560px] flex-col gap-4 xl:flex-row">
        <motion.aside
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={sidebarTransition}
          className="hidden h-full w-[248px] shrink-0 xl:block"
        >
          <div className="app-surface-card-strong flex h-full flex-col rounded-[22px] p-3">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="app-surface-dense flex h-9 w-9 items-center justify-center rounded-xl border-[color:var(--theme-border-primary)] text-[color:var(--theme-accent-primary)]">
                <Palette className="h-[18px] w-[18px]" />
              </div>
              <div>
                <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">{t("settings.settingsLabel")}</div>
                <div className="text-[11px] text-[color:var(--theme-text-secondary)]">{isEnglish ? "Preferences" : "偏好设置"}</div>
              </div>
            </div>

            <nav className="mt-3 space-y-1">
              {sectionItems.map((item) => {
                const Icon = item.icon;
                const active = item.key === activeSection;
                const sectionText = getSectionText(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSectionClick(item)}
                    className={cn(
                      "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-200",
                      active
                        ? "border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,var(--theme-border-primary)_72%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-secondary)_90%)]"
                        : "app-surface-dense border border-transparent hover:bg-[color:var(--theme-bg-hover)]"
                    )}
                  >
                    <div className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-lg border transition-all",
                      active
                        ? "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_28%,var(--theme-border-primary)_72%)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_12%,var(--theme-bg-secondary)_88%)] text-[color:var(--theme-accent-primary)]"
                        : "app-surface-card border-transparent text-[color:var(--theme-text-secondary)] shadow-none"
                    )}>
                      <Icon className="h-[18px] w-[18px]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[color:var(--theme-text-primary)]">{sectionText.label}</div>
                      <div className="mt-0.5 truncate text-[11px] text-[color:var(--theme-text-secondary)]">{sectionText.desc}</div>
                    </div>
                    {active ? <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--theme-accent-primary)]" /> : null}
                  </button>
                );
              })}
            </nav>
          </div>
        </motion.aside>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={contentTransition}
          className="min-h-0 min-w-0 flex-1 overflow-hidden"
        >
          <div className="app-surface-card-strong relative flex h-full min-h-0 flex-col overflow-hidden rounded-[24px] p-3 md:p-4">
            <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-bg-hover)_42%,transparent),transparent_18%,transparent_84%,color-mix(in_srgb,var(--theme-bg-hover)_24%,transparent))]" />
            <div className="relative z-10 min-h-0 flex-1 overflow-y-auto xl:overflow-hidden">{children}</div>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
