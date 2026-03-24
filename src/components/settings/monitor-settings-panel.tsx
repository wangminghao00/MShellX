"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import {
  DESKTOP_COLOR_DEPTH_OPTIONS,
  DESKTOP_FPS_OPTIONS,
  DESKTOP_QUALITY_OPTIONS,
  MONITOR_REFRESH_INTERVALS,
} from "@models/config";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsInfoList,
  SettingsPane,
  SettingsToggle,
} from "./settings-primitives";

export function MonitorSettingsPanel() {
  const router = useRouter();
  const { t } = useI18n();
  const { config, updateConfig } = useConfigStore();
  const performanceModeEnabled = !config.lowPerfMode;

  const refreshOptions = useMemo(
    () =>
      MONITOR_REFRESH_INTERVALS.map((interval) => ({
        value: interval,
        label: `${interval}ms`,
        description:
          interval === 1000
            ? t("monitorSettings.fullCharts")
            : interval === 5000
              ? t("monitorSettings.recommended")
              : interval === 10000
                ? t("monitorSettings.lowerCost")
                : t("systemSettings.higherRefreshCost"),
      })),
    [t],
  );

  const fpsOptions = useMemo(
    () =>
      DESKTOP_FPS_OPTIONS.map((value) => ({
        value,
        label: value === "auto" ? t("systemSettings.auto") : `${value} FPS`,
      })),
    [t],
  );

  const qualityOptions = useMemo(
    () =>
      DESKTOP_QUALITY_OPTIONS.map((value) => ({
        value,
        label: t(`systemSettings.${value}`),
      })),
    [t],
  );

  const colorDepthOptions = useMemo(
    () =>
      DESKTOP_COLOR_DEPTH_OPTIONS.map((value) => ({
        value,
        label: t(`systemSettings.${value}`),
      })),
    [t],
  );

  return (
    <div className="space-y-3">
      <SettingsPane>
        <SettingsGroup
          title={t("monitorSettings.refreshTitle")}
          subtitle={t("monitorSettings.refreshDesc")}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {refreshOptions.map((option) => (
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
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("monitorSettings.panelTitle")}
          subtitle={t("monitorSettings.panelDesc")}
        >
          <div className="grid gap-3 xl:grid-cols-[0.92fr_1.08fr]">
            <div className="space-y-3">
              <SettingsToggle
                label={t("systemSettings.lowPerformanceMode")}
                description={t("systemSettings.lowPerformanceModeDesc")}
                value={performanceModeEnabled}
                onToggle={() => updateConfig({ lowPerfMode: !config.lowPerfMode })}
              />
              <SettingsToggle
                label={t("monitorSettings.networkTrend")}
                description={t("monitorSettings.networkTrendDesc")}
                value={config.monitorRefreshInterval <= 5000}
                onToggle={() =>
                  updateConfig({
                    monitorRefreshInterval:
                      config.monitorRefreshInterval <= 5000 ? 10000 : 5000,
                  })
                }
              />
            </div>

            <SettingsInfoList
              items={[
                {
                  label: t("monitorSettings.snapshotTitle"),
                  value: t("monitorSettings.signals"),
                },
                {
                  label: t("systemSettings.monitorInterval"),
                  value: `${config.monitorRefreshInterval}ms`,
                },
                {
                  label: t("systemSettings.desktopFps"),
                  value:
                    config.desktopFPS === "auto"
                      ? t("systemSettings.auto")
                      : `${config.desktopFPS} FPS`,
                },
                {
                  label: t("systemSettings.desktopQuality"),
                  value: t(`systemSettings.${config.desktopQuality}`),
                },
                {
                  label: t("systemSettings.desktopColorDepth"),
                  value: t(`systemSettings.${config.desktopColorDepth}`),
                },
              ]}
            />
          </div>
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("systemSettings.desktopFps")}
          subtitle={t("systemSettings.runtimeConfigDesc")}
        >
          <div className="grid gap-3 xl:grid-cols-[0.9fr_1.1fr]">
            <div className="grid gap-2 sm:grid-cols-2">
              {fpsOptions.map((option) => (
                <SettingsChoice
                  key={String(option.value)}
                  active={config.desktopFPS === option.value}
                  label={option.label}
                  onClick={() => updateConfig({ desktopFPS: option.value })}
                  accent="var(--theme-info)"
                />
              ))}
            </div>

            <div className="space-y-3">
              <SettingsGroup title={t("systemSettings.desktopQuality")}>
                <div className="grid gap-2 sm:grid-cols-3">
                  {qualityOptions.map((option) => (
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
                  {colorDepthOptions.map((option) => (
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

      <SettingsPane>
        <SettingsGroup
          title={t("monitorSettings.actionTitle")}
          subtitle={t("monitorSettings.openWorkspaceDesc")}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="rounded-full px-4"
              onClick={() => router.push("/workspace")}
            >
              {t("monitorSettings.openWorkspace")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full px-4"
              onClick={() =>
                updateConfig({
                  lowPerfMode: false,
                  monitorRefreshInterval: 5000,
                  desktopFPS: "auto",
                  desktopQuality: "balanced",
                  desktopColorDepth: "auto",
                })
              }
            >
              {t("monitorSettings.resetMonitor")}
            </Button>
          </div>
        </SettingsGroup>
      </SettingsPane>
    </div>
  );
}
