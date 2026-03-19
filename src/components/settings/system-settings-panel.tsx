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
  const { t, isEnglish } = useI18n();

  const languageOptions = useMemo<LanguageOption[]>(
    () => [
      { value: "zh-CN", label: t("common.languageZh"), accent: "var(--theme-accent-primary)" },
      { value: "zh-TW", label: t("common.languageTw"), accent: "var(--theme-accent-secondary)" },
      { value: "en-US", label: t("common.languageEn"), accent: "var(--theme-success)" },
    ],
    [t]
  );

  const monitorIntervalOptions = useMemo(
    () =>
      MONITOR_REFRESH_INTERVALS.map((interval) => ({
        value: interval,
        label: `${interval}ms`,
        description:
          interval <= 2000
            ? isEnglish
              ? "Higher refresh cost"
              : "刷新更快，负载更高"
            : interval === 5000
              ? isEnglish
                ? "Recommended baseline"
                : "推荐基线"
              : isEnglish
                ? "Lowest monitoring cost"
                : "监控成本最低",
      })),
    [isEnglish],
  );

  const desktopFpsOptions = useMemo<DesktopFpsOption[]>(
    () => [
      { value: "auto", label: isEnglish ? "Auto" : "自动" },
      { value: 15, label: "15 FPS" },
      { value: 24, label: "24 FPS" },
      { value: 30, label: "30 FPS" },
      { value: 45, label: "45 FPS" },
      { value: 60, label: "60 FPS" },
    ],
    [isEnglish],
  );

  const desktopQualityOptions = useMemo<DesktopQualityOption[]>(
    () => [
      { value: "low", label: isEnglish ? "Low" : "低" },
      { value: "balanced", label: isEnglish ? "Balanced" : "均衡" },
      { value: "high", label: isEnglish ? "High" : "高" },
    ],
    [isEnglish],
  );

  const desktopColorDepthOptions = useMemo<DesktopColorDepthOption[]>(
    () => [
      { value: "auto", label: isEnglish ? "Auto" : "自动" },
      { value: "low", label: isEnglish ? "Low" : "低" },
      { value: "medium", label: isEnglish ? "Medium" : "中" },
      { value: "high", label: isEnglish ? "High" : "高" },
      { value: "full", label: isEnglish ? "Full" : "全彩" },
    ],
    [isEnglish],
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
            subtitle={isEnglish ? "Manage language, assistant entry and download defaults for the app." : "管理应用语言、AI 入口与默认下载位置。"}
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
                    label={isEnglish ? "Enable floating AI entry" : "启用 AI 浮动入口"}
                    description={isEnglish ? "Show the global assistant entry on every page." : "在所有页面显示全局 AI 助手入口。"}
                    value={config.aiAssistantEnabled}
                    onToggle={() => updateConfig({ aiAssistantEnabled: !config.aiAssistantEnabled })}
                  />
                </SettingsGroup>
              </div>

              <SettingsGroup title={isEnglish ? "Default Download Path" : "默认下载路径"}>
                <div className="app-surface-dense rounded-xl px-3 py-3">
                  <div className="mb-2 text-[12px] text-[color:var(--theme-text-secondary)]">
                    {isEnglish
                      ? "When set, workspace downloads save directly into this folder."
                      : "设置后，工作区下载会直接保存到这个目录。"}
                  </div>
                  <Input
                    value={config.defaultDownloadPath}
                    onChange={(event) =>
                      updateConfig({ defaultDownloadPath: event.target.value })
                    }
                    placeholder={
                      isEnglish
                        ? "e.g. C:\\Users\\me\\Downloads\\MShellX"
                        : "例如：C:\\Users\\me\\Downloads\\MShellX"
                    }
                    className="h-10 rounded-xl border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_78%,transparent)] text-xs"
                  />
                  <div className="mt-2 text-[11px] text-[color:var(--theme-text-secondary)]">
                    {config.defaultDownloadPath
                      ? config.defaultDownloadPath
                      : isEnglish
                        ? "When empty, the app asks for a path at download time."
                        : "留空时，下载文件会在下载时询问路径。"}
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
            title={isEnglish ? "Runtime Config" : "运行配置"}
            subtitle={isEnglish ? "Quickly tune monitoring and remote desktop defaults." : "快速调整监控与远控的高频参数。"}
          >
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1">
              <div className="app-surface-dense rounded-xl px-3 py-3">
                <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  {isEnglish ? "Current Monitor" : "当前监控"}
                </div>
                <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
                  {effectiveMonitorInterval}ms
                </div>
              </div>
              <div className="app-surface-dense rounded-xl px-3 py-3">
                <div className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  {isEnglish ? "Current FPS" : "当前 FPS"}
                </div>
                <div className="mt-1 text-sm font-medium text-[color:var(--theme-text-primary)]">
                  {effectiveDesktopFps}
                </div>
              </div>
            </div>

            <SettingsToggle
              label={isEnglish ? "Low Performance Mode" : "低配模式"}
              description={isEnglish ? "Disable heavy effects and clamp monitoring / desktop load." : "关闭高成本特效，并自动压低监控与远控负载。"}
              value={config.lowPerfMode}
              onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
            />

            <SettingsGroup title={isEnglish ? "Monitor Interval" : "监控刷新"}>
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

            <SettingsGroup title={isEnglish ? "Desktop FPS" : "远控 FPS"}>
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
              <SettingsGroup title={isEnglish ? "Desktop Quality" : "远控画质"}>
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

              <SettingsGroup title={isEnglish ? "Desktop Color Depth" : "远控色深"}>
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
