"use client";

import { Activity, BarChart3 } from "lucide-react";
import { useAppNavigate } from "@hooks/app/router-navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG, MONITOR_REFRESH_INTERVALS } from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsToggle } from "./settings-primitives";

export function MonitorSettingsPanel() {
  const router = useAppNavigate();
  const { t } = useI18n();
  const { config, updateConfig } = useConfigStore();

  const labels = {
    refreshTitle: t("monitorSettings.refreshTitle"),
    refreshDesc: t("monitorSettings.refreshDesc"),
    speedFast: t("monitorSettings.speedFast"),
    speedBalanced: t("monitorSettings.speedBalanced"),
    speedLight: t("monitorSettings.speedLight"),
    panelTitle: t("monitorSettings.panelTitle"),
    panelDesc: t("monitorSettings.panelDesc"),
    networkTrend: t("monitorSettings.networkTrend"),
    networkTrendDesc: t("monitorSettings.networkTrendDesc"),
    presetTitle: t("monitorSettings.presetTitle"),
    presetDesc: t("monitorSettings.presetDesc"),
    snapshotTitle: t("monitorSettings.snapshotTitle"),
    actionTitle: t("monitorSettings.actionTitle"),
    resetMonitor: t("monitorSettings.resetMonitor"),
    resetMonitorDesc: t("monitorSettings.resetMonitorDesc"),
    openWorkspace: t("monitorSettings.openWorkspace"),
    openWorkspaceDesc: t("monitorSettings.openWorkspaceDesc"),
    refresh: t("monitorSettings.refresh"),
    chartPanel: t("monitorSettings.chartPanel"),
    processPanel: t("monitorSettings.processPanel"),
    realtime: t("monitorSettings.realtime"),
    balanced: t("monitorSettings.balanced"),
    light: t("monitorSettings.light"),
    fullCharts: t("monitorSettings.fullCharts"),
    recommended: t("monitorSettings.recommended"),
    lowerCost: t("monitorSettings.lowerCost"),
    signals: t("monitorSettings.signals"),
  };

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.04fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <SettingsGroup title={t("settings.sectionMonitor")} subtitle={t("settings.sectionMonitorDesc")}>
            <div className="grid gap-2 xl:grid-cols-[1fr_1fr]">
              <SettingsGroup title={labels.refreshTitle} subtitle={labels.refreshDesc}>
                <div className="grid gap-2">
                  {MONITOR_REFRESH_INTERVALS.map((interval) => (
                    <SettingsChoice
                      key={interval}
                      active={config.monitorRefreshInterval === interval}
                      label={`${interval}ms`}
                      description={
                        interval <= 2000
                          ? labels.speedFast
                          : interval === 5000
                            ? labels.speedBalanced
                            : labels.speedLight
                      }
                      onClick={() => updateConfig({ monitorRefreshInterval: interval })}
                      accent="var(--theme-accent-primary)"
                    />
                  ))}
                </div>
              </SettingsGroup>

              <SettingsGroup title={labels.panelTitle} subtitle={labels.panelDesc}>
                <div className="grid gap-2">
                  <SettingsToggle
                    label={t("workspace.runningProcesses")}
                    description={t("workspace.openProcessManager")}
                    value={config.monitorShowProcessList}
                    onToggle={() => updateConfig({ monitorShowProcessList: !config.monitorShowProcessList })}
                  />
                  <SettingsToggle
                    label={labels.networkTrend}
                    description={labels.networkTrendDesc}
                    value={config.monitorShowNetworkChart}
                    onToggle={() => updateConfig({ monitorShowNetworkChart: !config.monitorShowNetworkChart })}
                  />
                </div>
              </SettingsGroup>
            </div>
          </SettingsGroup>
        </SettingsPane>

        <SettingsPane>
          <SettingsGroup title={labels.presetTitle} subtitle={labels.presetDesc}>
            <div className="grid gap-2 sm:grid-cols-3">
              <SettingsChoice active={config.monitorRefreshInterval === 1000 && config.monitorShowNetworkChart && config.monitorShowProcessList} label={labels.realtime} description={labels.fullCharts} onClick={() => updateConfig({ monitorRefreshInterval: 1000, monitorShowNetworkChart: true, monitorShowProcessList: true })} accent="var(--theme-success)" />
              <SettingsChoice active={config.monitorRefreshInterval === 5000 && config.monitorShowNetworkChart && config.monitorShowProcessList} label={labels.balanced} description={labels.recommended} onClick={() => updateConfig({ monitorRefreshInterval: 5000, monitorShowNetworkChart: true, monitorShowProcessList: true })} accent="var(--theme-accent-primary)" />
              <SettingsChoice active={config.monitorRefreshInterval === 10000 && !config.monitorShowNetworkChart} label={labels.light} description={labels.lowerCost} onClick={() => updateConfig({ monitorRefreshInterval: 10000, monitorShowNetworkChart: false, monitorShowProcessList: true })} accent="var(--theme-warning)" />
            </div>
          </SettingsGroup>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={labels.snapshotTitle}>
            <SettingsInfoList
              items={[
                { label: labels.refresh, value: `${config.monitorRefreshInterval}ms` },
                { label: labels.chartPanel, value: config.monitorShowNetworkChart ? t("common.enabled") : t("common.disabled") },
                { label: labels.processPanel, value: config.monitorShowProcessList ? t("common.enabled") : t("common.disabled") },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={labels.actionTitle}>
            <div className="grid gap-2">
              <SettingsChoice active label={labels.resetMonitor} description={labels.resetMonitorDesc} onClick={() => updateConfig({ monitorRefreshInterval: DEFAULT_CONFIG.monitorRefreshInterval, monitorShowNetworkChart: DEFAULT_CONFIG.monitorShowNetworkChart, monitorShowProcessList: DEFAULT_CONFIG.monitorShowProcessList })} accent="var(--theme-error)" />
              <SettingsChoice active label={labels.openWorkspace} description={labels.openWorkspaceDesc} onClick={() => router.push("/workspace")} accent="var(--theme-accent-secondary)" />
            </div>
          </SettingsGroup>

          <SettingsGroup title={labels.signals}>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
              <div className="app-surface-dense rounded-2xl px-3 py-2.5">
                <div className="mb-1 inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  <BarChart3 className="h-3.5 w-3.5" />
                  {labels.chartPanel}
                </div>
                <div className="text-sm text-[color:var(--theme-text-primary)]">{labels.networkTrend}</div>
              </div>
              <div className="app-surface-dense rounded-2xl px-3 py-2.5">
                <div className="mb-1 inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[color:var(--theme-text-secondary)]">
                  <Activity className="h-3.5 w-3.5" />
                  {labels.processPanel}
                </div>
                <div className="text-sm text-[color:var(--theme-text-primary)]">{t("workspace.runningProcesses")}</div>
              </div>
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}


