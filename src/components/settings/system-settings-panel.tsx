"use client";

import { useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { Input } from "@components/ui/input";
import {
  MONITOR_REFRESH_INTERVALS,
  resolveEffectiveDesktopFps,
  resolveEffectiveMonitorRefreshInterval,
  type AppConfig,
} from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsPane, SettingsToggle } from "./settings-primitives";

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

  const effectiveMonitorInterval = resolveEffectiveMonitorRefreshInterval(
    config.monitorRefreshInterval,
    config.lowPerfMode,
  );
  const effectiveDesktopFps = resolveEffectiveDesktopFps(config);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.02fr)_340px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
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
                    onToggle={() => updateConfig({ aiAssistantEnabled: !config.aiAssistantEnabled })}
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
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup
            title={t("systemSettings.runtimeConfig")}
            subtitle={t("systemSettings.runtimeConfigDesc")}
          >
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
              <div className="app-surface-dense rounded-xl px-3 py-3">
                <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  {t("systemSettings.currentMonitor")}
                </div>
                <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
                  {effectiveMonitorInterval}ms
                </div>
              </div>
              <div className="app-surface-dense rounded-xl px-3 py-3">
                <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  {t("systemSettings.currentFps")}
                </div>
                <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
                  {effectiveDesktopFps}
                </div>
              </div>
            </div>

            <SettingsToggle
              label={t("systemSettings.lowPerformanceMode")}
              description={t("systemSettings.lowPerformanceModeDesc")}
              value={config.lowPerfMode}
              onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
            />

            <SettingsGroup title={t("systemSettings.monitorInterval")}>
              <div className="grid gap-2">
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
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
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

            <div className="grid gap-3">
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
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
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
        </div>
      </aside>
    </div>
  );
}
