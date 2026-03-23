"use client";

import { useAppNavigate } from "@hooks/app/router-navigation";
import { useLogs } from "@hooks/runtime/use-logs";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsToggle } from "./settings-primitives";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";

export function HelpSettingsPanel() {
  const router = useAppNavigate();
  const { t } = useI18n();
  const { logs } = useLogs();
  const { config, updateConfig } = useConfigStore();
  const errorCount = logs.filter((item) => item.level === "error").length;
  const warnCount = logs.filter((item) => item.level === "warn").length;
  const serviceState = errorCount > 0 ? t("helpSettings.attention") : t("helpSettings.healthy");

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.06fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[0.94fr_1.06fr]">
            <SettingsGroup title={t("helpSettings.resources")} subtitle={t("helpSettings.resourcesDesc")}>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
                <SettingsChoice active label={t("helpSettings.workspace")} description={t("helpSettings.workspaceDesc")} onClick={() => router.push("/workspace")} accent="var(--theme-accent-primary)" />
                <SettingsChoice active label={t("helpSettings.tasks")} description={t("helpSettings.tasksDesc")} onClick={() => router.push("/tasks")} accent="var(--theme-accent-secondary)" />
                <SettingsChoice active label={t("helpSettings.aiSettings")} description={t("helpSettings.aiSettingsDesc")} onClick={() => router.push("/settings/ai")} accent="var(--theme-warning)" />
              </div>
            </SettingsGroup>

            <SettingsGroup title={t("helpSettings.guides")} subtitle={t("helpSettings.guidesDesc")}>
              <div className="grid gap-2">
                <SettingsChoice active label={t("helpSettings.connectionFlow")} description={t("helpSettings.connectionFlowDesc")} onClick={() => router.push("/connections")} accent="var(--theme-accent-primary)" />
                <SettingsChoice active label={t("helpSettings.terminalWorkflow")} description={t("helpSettings.terminalWorkflowDesc")} onClick={() => router.push("/settings/terminal")} accent="var(--theme-success)" />
                <SettingsChoice active label={t("helpSettings.themeWorkflow")} description={t("helpSettings.themeWorkflowDesc")} onClick={() => router.push("/settings/theme")} accent="var(--theme-warning)" />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[0.9fr_1.1fr]">
            <SettingsGroup title={t("helpSettings.shortcuts")}>
              <SettingsInfoList
                items={[
                  { label: t("helpSettings.quickPanel"), value: "Ctrl / Cmd + K" },
                  { label: t("helpSettings.newTerminal"), value: "Ctrl + Shift + T" },
                  { label: t("helpSettings.splitTerminal"), value: "Ctrl + Shift + D" },
                  { label: t("helpSettings.clearTerminal"), value: "Ctrl + L" },
                ]}
              />
            </SettingsGroup>

            <SettingsGroup title={t("helpSettings.support")}>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
                <SettingsChoice active label={t("helpSettings.logsPanel")} description={t("helpSettings.logsPanelDesc")} onClick={() => router.push("/")} accent="var(--theme-success)" />
                <SettingsChoice active label={t("helpSettings.systemMonitor")} description={t("helpSettings.systemMonitorDesc")} onClick={() => router.push("/workspace")} accent="var(--theme-info)" />
              </div>
              <div className="mt-2 space-y-2">
                <SettingsToggle label={t("helpSettings.frontendLogs")} description={t("helpSettings.frontendLogsDesc")} value={config.frontendLogsEnabled} onToggle={() => updateConfig({ frontendLogsEnabled: !config.frontendLogsEnabled })} />
                <SettingsToggle label={t("helpSettings.suppressDevNoise")} description={t("helpSettings.suppressDevNoiseDesc")} value={config.suppressDevServerLogs} onToggle={() => updateConfig({ suppressDevServerLogs: !config.suppressDevServerLogs })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={t("helpSettings.supportStatus")}>
            <SettingsInfoList
              items={[
                { label: t("helpSettings.service"), value: serviceState },
                { label: t("helpSettings.errors"), value: String(errorCount) },
                { label: t("helpSettings.warnings"), value: String(warnCount) },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={t("helpSettings.reference")}>
            <div className="grid gap-2">
              <SettingsChoice active label={t("helpSettings.knowledgeBase")} onClick={() => router.push("/help")} accent="var(--theme-accent-primary)" />
              <SettingsChoice active label={t("helpSettings.securityNotes")} onClick={() => router.push("/settings/help")} accent="var(--theme-success)" />
              <SettingsChoice active label={t("helpSettings.operationGuide")} onClick={() => router.push("/settings/help")} accent="var(--theme-warning)" />
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}


