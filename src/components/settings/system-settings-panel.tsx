"use client";

import { useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { Input } from "@components/ui/input";
import {
  MONITOR_REFRESH_INTERVALS,
  type AppConfig,
} from "@models/config";
import {
  SettingsChoice,
  SettingsGroup,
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

export function SystemSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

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

  return (
    <div className="space-y-3">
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
                  placeholder={t("systemSettings.defaultDownloadPlaceholder")}
                  className="h-10 rounded-xl border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-xs"
                />
                <div className="mt-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                  {config.defaultDownloadPath || t("systemSettings.defaultDownloadEmpty")}
                </div>
              </div>
            </SettingsGroup>
          </div>
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("systemSettings.runtimeConfig")}
          subtitle={t("systemSettings.runtimeConfigDesc")}
        >
          <SettingsToggle
            label={t("systemSettings.lowPerformanceMode")}
            description={t("systemSettings.lowPerformanceModeDesc")}
            value={config.lowPerfMode}
            onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
          />

          <div className="grid gap-3 xl:grid-cols-[0.94fr_1.06fr]">
            <SettingsGroup title={t("systemSettings.monitorInterval")}>
              <div className="grid gap-2 sm:grid-cols-2">
                {monitorIntervalOptions.map((option) => (
                  <SettingsChoice
                    key={option.value}
                    active={config.monitorRefreshInterval === option.value}
                    label={option.label}
                    description={option.description}
                    onClick={() => updateConfig({ monitorRefreshInterval: option.value })}
                    accent="var(--theme-accent-primary)"
                  />
                ))}
              </div>
            </SettingsGroup>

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
          </div>

          <div className="grid gap-3 xl:grid-cols-[0.94fr_1.06fr]">
            <SettingsGroup title={t("systemSettings.desktopQuality")}>
              <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                {desktopQualityOptions.map((option) => (
                  <SettingsChoice
                    key={option.value}
                    active={config.desktopQuality === option.value}
                    label={option.label}
                    onClick={() => updateConfig({ desktopQuality: option.value })}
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
                    onClick={() => updateConfig({ desktopColorDepth: option.value })}
                    accent="var(--theme-success)"
                  />
                ))}
              </div>
            </SettingsGroup>
          </div>
        </SettingsGroup>
      </SettingsPane>
    </div>
  );
}
