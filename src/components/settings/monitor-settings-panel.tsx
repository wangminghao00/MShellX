"use client";

import { Activity, BarChart3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG, MONITOR_REFRESH_INTERVALS } from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsToggle } from "./settings-primitives";

export function MonitorSettingsPanel() {
  const router = useRouter();
  const { t, locale } = useI18n();
  const { config, updateConfig } = useConfigStore();
  const isEnglish = locale === "en-US";

  const labels = {
    refreshTitle: isEnglish ? "Refresh Interval" : "刷新间隔",
    refreshDesc: isEnglish ? "Control monitor polling cadence." : "控制监控轮询节奏。",
    speedFast: isEnglish ? "Fast" : "快速",
    speedBalanced: isEnglish ? "Balanced" : "均衡",
    speedLight: isEnglish ? "Low load" : "低负载",
    panelTitle: isEnglish ? "Workspace Monitor Panels" : "工作区监控面板",
    panelDesc: isEnglish ? "Control which monitor modules are visible." : "控制监控模块的显示状态。",
    networkTrend: isEnglish ? "Network Trend" : "网络趋势",
    networkTrendDesc: isEnglish ? "Show network charts in workspace monitor surfaces." : "在工作区监控视图中显示网络趋势图。",
    presetTitle: isEnglish ? "Monitor Presets" : "监控预设",
    presetDesc: isEnglish ? "Quickly balance freshness and render cost." : "快速平衡刷新及时性与渲染成本。",
    snapshotTitle: isEnglish ? "Runtime Snapshot" : "运行时快照",
    actionTitle: isEnglish ? "Actions" : "操作",
    resetMonitor: isEnglish ? "Reset Monitor" : "重置监控",
    resetMonitorDesc: isEnglish ? "Restore monitor settings to defaults." : "将监控设置恢复为默认值。",
    openWorkspace: isEnglish ? "Open Workspace" : "打开工作区",
    openWorkspaceDesc: isEnglish ? "Preview monitor surfaces in the workspace." : "在工作区中预览监控面板效果。",
    refresh: isEnglish ? "Refresh" : "刷新",
    chartPanel: isEnglish ? "Chart Panel" : "图表面板",
    processPanel: isEnglish ? "Process Panel" : "进程面板",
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
                      description={interval <= 2000 ? labels.speedFast : interval === 5000 ? labels.speedBalanced : labels.speedLight}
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
              <SettingsChoice active={config.monitorRefreshInterval === 1000 && config.monitorShowNetworkChart && config.monitorShowProcessList} label={isEnglish ? "Realtime" : "实时"} description="1000ms · full charts" onClick={() => updateConfig({ monitorRefreshInterval: 1000, monitorShowNetworkChart: true, monitorShowProcessList: true })} accent="var(--theme-success)" />
              <SettingsChoice active={config.monitorRefreshInterval === 5000 && config.monitorShowNetworkChart && config.monitorShowProcessList} label={isEnglish ? "Balanced" : "均衡"} description="5000ms · recommended" onClick={() => updateConfig({ monitorRefreshInterval: 5000, monitorShowNetworkChart: true, monitorShowProcessList: true })} accent="var(--theme-accent-primary)" />
              <SettingsChoice active={config.monitorRefreshInterval === 10000 && !config.monitorShowNetworkChart} label={isEnglish ? "Light" : "轻量"} description="10000ms · lower cost" onClick={() => updateConfig({ monitorRefreshInterval: 10000, monitorShowNetworkChart: false, monitorShowProcessList: true })} accent="var(--theme-warning)" />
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
              <SettingsChoice active label={labels.openWorkspace} description={labels.openWorkspaceDesc} onClick={() => router.push('/workspace')} accent="var(--theme-accent-secondary)" />
            </div>
          </SettingsGroup>

          <SettingsGroup title={isEnglish ? "Signals" : "监控信号"}>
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
