"use client";

import { Bot, Download, Gauge, Globe2, Monitor, type LucideIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { useHostEnvironmentStore } from "@stores/system/use-host-environment-store";
import { Input } from "@components/ui/input";
import { MONITOR_REFRESH_INTERVALS, type AppConfig } from "@models/config";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsInfoList,
  SettingsPane,
  SettingsToggle,
} from "./settings-primitives";

type LanguageOption = {
  value: AppConfig["language"];
  label: string;
  accent: string;
};

type DesktopFpsOption = {
  value: AppConfig["desktopFPS"];
  label: string;
};

type DesktopQualityOption = {
  value: AppConfig["desktopQuality"];
  label: string;
};

type DesktopColorDepthOption = {
  value: AppConfig["desktopColorDepth"];
  label: string;
};

function SystemSideCard({
  title,
  subtitle,
  icon: Icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[14px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_72%,transparent)] p-2.5">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[color:var(--theme-text-secondary)]">
        <Icon className="h-3.5 w-3.5" />
        <span>{title}</span>
      </div>
      {subtitle ? (
        <div className="mb-2 text-[11px] text-[color:var(--theme-text-secondary)]">
          {subtitle}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function SystemSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const hostEnvironment = useHostEnvironmentStore((state) => state.environment);
  const { t } = useI18n();
  const performanceModeEnabled = !config.lowPerfMode;
  const downloadPlaceholderPath =
    hostEnvironment.hostPaths.downloadsDir.trim() ||
    (hostEnvironment.hostPlatform === "windows"
      ? "C:\\Users\\me\\Downloads"
      : "/Users/me/Downloads");

  const languageOptions = useMemo<LanguageOption[]>(
    () => [
      { value: "zh-CN", label: t("common.languageZh"), accent: "var(--theme-accent-primary)" },
      { value: "zh-TW", label: t("common.languageTw"), accent: "var(--theme-accent-secondary)" },
      { value: "en-US", label: t("common.languageEn"), accent: "var(--theme-success)" },
    ],
    [t],
  );

  const monitorIntervalOptions = useMemo(
    () =>
      MONITOR_REFRESH_INTERVALS.map((interval) => ({
        value: interval,
        label: `${interval}ms`,
        description:
          interval <= 2000
            ? t("systemSettings.higherRefreshCost")
            : interval === 5000
              ? t("systemSettings.recommendedBaseline")
              : t("systemSettings.lowestMonitoringCost"),
      })),
    [t],
  );

  const desktopFpsOptions = useMemo<DesktopFpsOption[]>(
    () => [
      { value: "auto", label: t("systemSettings.auto") },
      { value: 15, label: "15 FPS" },
      { value: 24, label: "24 FPS" },
      { value: 30, label: "30 FPS" },
      { value: 45, label: "45 FPS" },
      { value: 60, label: "60 FPS" },
    ],
    [t],
  );

  const desktopQualityOptions = useMemo<DesktopQualityOption[]>(
    () => [
      { value: "low", label: t("systemSettings.low") },
      { value: "balanced", label: t("systemSettings.balanced") },
      { value: "high", label: t("systemSettings.high") },
    ],
    [t],
  );

  const desktopColorDepthOptions = useMemo<DesktopColorDepthOption[]>(
    () => [
      { value: "auto", label: t("systemSettings.auto") },
      { value: "low", label: t("systemSettings.low") },
      { value: "medium", label: t("systemSettings.medium") },
      { value: "high", label: t("systemSettings.high") },
      { value: "full", label: t("systemSettings.full") },
    ],
    [t],
  );

  const currentLanguageLabel =
    languageOptions.find((option) => option.value === config.language)?.label ?? config.language;
  const currentAiEntryLabel = config.aiAssistantEnabled
    ? t("aiSettings.on")
    : t("aiSettings.off");
  const currentDesktopFpsLabel =
    config.desktopFPS === "auto" ? t("systemSettings.auto") : `${config.desktopFPS} FPS`;
  const currentDesktopQualityLabel = t(`systemSettings.${config.desktopQuality}`);
  const currentDesktopColorDepthLabel = t(`systemSettings.${config.desktopColorDepth}`);
  const currentDownloadPathLabel =
    config.defaultDownloadPath || t("systemSettings.defaultDownloadEmpty");

  return (
    <div className="grid gap-3 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1.18fr)_300px]">
      <div className="min-w-0 space-y-3 xl:min-h-0 xl:overflow-x-hidden xl:overflow-y-auto xl:pr-1">
        <SettingsPane>
          <SettingsGroup
            title={t("settings.sectionSystem")}
            subtitle={t("systemSettings.manageDefaults")}
          >
            <div className="grid gap-3 xl:grid-cols-[0.95fr_1.05fr]">
              <div className="space-y-3">
                <SettingsGroup title={t("theme.language")}>
                  <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                    {languageOptions.map((option) => (
                      <SettingsChoice
                        key={option.value}
                        active={config.language === option.value}
                        label={option.label}
                        onClick={() => updateConfig({ language: option.value })}
                        accent={option.accent}
                      />
                    ))}
                  </div>
                </SettingsGroup>

                <SettingsGroup title={t("ai.title")}>
                  <SettingsToggle
                    label={t("systemSettings.enableFloatingAiEntry")}
                    description={t("systemSettings.enableFloatingAiEntryDesc")}
                    value={config.aiAssistantEnabled}
                    onToggle={() =>
                      updateConfig({ aiAssistantEnabled: !config.aiAssistantEnabled })
                    }
                  />
                </SettingsGroup>
              </div>

              <SettingsGroup title={t("systemSettings.defaultDownloadPath")}>
                <div className="app-surface-dense rounded-xl px-3 py-3">
                  <div className="mb-2 text-[12px] text-[color:var(--theme-text-secondary)]">
                    {t("systemSettings.defaultDownloadPathDesc")}
                  </div>
                  <Input
                    value={config.defaultDownloadPath}
                    onChange={(event) =>
                      updateConfig({ defaultDownloadPath: event.target.value })
                    }
                    placeholder={t("systemSettings.defaultDownloadPlaceholder", {
                      path: downloadPlaceholderPath,
                    })}
                    className="h-10 rounded-xl border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-xs"
                  />
                  <div className="mt-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                    {currentDownloadPathLabel}
                  </div>
                </div>
              </SettingsGroup>
            </div>
          </SettingsGroup>
        </SettingsPane>

        <div className="grid gap-3 xl:grid-cols-[0.96fr_1.04fr]">
          <SettingsPane>
            <SettingsGroup
              title={t("systemSettings.runtimeConfig")}
              subtitle={t("systemSettings.runtimeConfigDesc")}
            >
              <div className="space-y-3">
                <SettingsToggle
                  label={t("systemSettings.lowPerformanceMode")}
                  description={t("systemSettings.lowPerformanceModeDesc")}
                  value={performanceModeEnabled}
                  onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
                />

                <SettingsGroup title={t("systemSettings.monitorInterval")}>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {monitorIntervalOptions.map((option) => (
                      <SettingsChoice
                        key={option.value}
                        active={config.monitorRefreshInterval === option.value}
                        label={option.label}
                        description={option.description}
                        onClick={() =>
                          updateConfig({ monitorRefreshInterval: option.value })
                        }
                        accent="var(--theme-accent-primary)"
                      />
                    ))}
                  </div>
                </SettingsGroup>
              </div>
            </SettingsGroup>
          </SettingsPane>

          <SettingsPane>
            <SettingsGroup
              title={t("systemSettings.desktopFps")}
              subtitle={t("systemSettings.runtimeConfigDesc")}
            >
              <div className="space-y-3">
                <SettingsGroup title={t("systemSettings.desktopFps")}>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {desktopFpsOptions.map((option) => (
                      <SettingsChoice
                        key={String(option.value)}
                        active={config.desktopFPS === option.value}
                        label={option.label}
                        onClick={() => updateConfig({ desktopFPS: option.value })}
                        accent="var(--theme-info)"
                      />
                    ))}
                  </div>
                </SettingsGroup>

                <div className="grid gap-3 sm:grid-cols-[0.92fr_1.08fr]">
                  <SettingsGroup title={t("systemSettings.desktopQuality")}>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {desktopQualityOptions.map((option) => (
                        <SettingsChoice
                          key={option.value}
                          active={config.desktopQuality === option.value}
                          label={option.label}
                          onClick={() =>
                            updateConfig({ desktopQuality: option.value })
                          }
                          accent="var(--theme-warning)"
                        />
                      ))}
                    </div>
                  </SettingsGroup>

                  <SettingsGroup title={t("systemSettings.desktopColorDepth")}>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {desktopColorDepthOptions.map((option) => (
                        <SettingsChoice
                          key={option.value}
                          active={config.desktopColorDepth === option.value}
                          label={option.label}
                          onClick={() =>
                            updateConfig({ desktopColorDepth: option.value })
                          }
                          accent="var(--theme-success)"
                        />
                      ))}
                    </div>
                  </SettingsGroup>
                </div>
              </div>
            </SettingsGroup>
          </SettingsPane>
        </div>
      </div>

      <aside className="app-surface-card rounded-[18px] p-3 xl:min-h-0 xl:overflow-y-auto">
        <div className="space-y-3">
          <SystemSideCard
            title={t("settings.sectionSystem")}
            subtitle={t("systemSettings.manageDefaults")}
            icon={Globe2}
          >
            <SettingsInfoList
              items={[
                { label: t("theme.language"), value: currentLanguageLabel },
                { label: t("ai.title"), value: currentAiEntryLabel },
              ]}
            />

            <div className="mt-2 rounded-[12px] border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] px-3 py-3">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                <Download className="h-3.5 w-3.5" />
                <span>{t("systemSettings.defaultDownloadPath")}</span>
              </div>
              <div className="mt-1 text-[12px] leading-5 text-[color:var(--theme-text-primary)] break-all">
                {currentDownloadPathLabel}
              </div>
            </div>
          </SystemSideCard>

          <SystemSideCard
            title={t("systemSettings.runtimeConfig")}
            subtitle={t("systemSettings.runtimeConfigDesc")}
            icon={Gauge}
          >
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <div className="app-surface-dense rounded-xl px-3 py-2.5">
                <div className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  <Bot className="h-3.5 w-3.5" />
                  <span>{t("systemSettings.lowPerformanceMode")}</span>
                </div>
                <div className="text-[13px] font-medium text-[color:var(--theme-text-primary)]">
                  {performanceModeEnabled ? t("aiSettings.on") : t("aiSettings.off")}
                </div>
              </div>

              <div className="app-surface-dense rounded-xl px-3 py-2.5">
                <div className="mb-1 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  <Gauge className="h-3.5 w-3.5" />
                  <span>{t("systemSettings.monitorInterval")}</span>
                </div>
                <div className="text-[13px] font-medium text-[color:var(--theme-text-primary)]">
                  {config.monitorRefreshInterval}ms
                </div>
              </div>
            </div>
          </SystemSideCard>

          <SystemSideCard
            title={t("systemSettings.desktopFps")}
            subtitle={t("systemSettings.desktopColorDepth")}
            icon={Monitor}
          >
            <SettingsInfoList
              items={[
                { label: t("systemSettings.desktopFps"), value: currentDesktopFpsLabel },
                {
                  label: t("systemSettings.desktopQuality"),
                  value: currentDesktopQualityLabel,
                },
                {
                  label: t("systemSettings.desktopColorDepth"),
                  value: currentDesktopColorDepthLabel,
                },
              ]}
            />
          </SystemSideCard>
        </div>
      </aside>
    </div>
  );
}
