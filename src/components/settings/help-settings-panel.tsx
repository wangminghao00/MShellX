"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import {
  SettingsChoice,
  SettingsGroup,
  SettingsInfoList,
  SettingsPane,
} from "./settings-primitives";

export function HelpSettingsPanel() {
  const router = useRouter();
  const { t } = useI18n();

  const resources = useMemo(
    () => [
      {
        label: t("helpSettings.workspace"),
        description: t("helpSettings.workspaceDesc"),
        path: "/workspace",
      },
      {
        label: t("helpSettings.tasks"),
        description: t("helpSettings.tasksDesc"),
        path: "/tasks",
      },
      {
        label: t("helpSettings.aiSettings"),
        description: t("helpSettings.aiSettingsDesc"),
        path: "/settings/ai",
      },
    ],
    [t],
  );

  const guides = useMemo(
    () => [
      {
        label: t("helpSettings.connectionFlow"),
        value: t("helpSettings.connectionFlowDesc"),
      },
      {
        label: t("helpSettings.terminalWorkflow"),
        value: t("helpSettings.terminalWorkflowDesc"),
      },
      {
        label: t("helpSettings.themeWorkflow"),
        value: t("helpSettings.themeWorkflowDesc"),
      },
      {
        label: t("helpSettings.quickPanel"),
        value: t("helpSettings.shortcuts"),
      },
    ],
    [t],
  );

  const references = useMemo(
    () => [
      {
        label: t("helpSettings.knowledgeBase"),
        value: t("helpSettings.reference"),
      },
      {
        label: t("helpSettings.securityNotes"),
        value: t("helpSettings.operationGuide"),
      },
      {
        label: t("helpSettings.supportStatus"),
        value: t("helpSettings.healthy"),
      },
    ],
    [t],
  );

  return (
    <div className="space-y-3">
      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.resources")}
          subtitle={t("helpSettings.resourcesDesc")}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            {resources.map((item) => (
              <SettingsChoice
                key={item.path}
                active={false}
                label={item.label}
                description={item.description}
                onClick={() => router.push(item.path)}
                accent="var(--theme-accent-primary)"
              />
            ))}
          </div>
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.guides")}
          subtitle={t("helpSettings.guidesDesc")}
        >
          <SettingsInfoList items={guides} />
        </SettingsGroup>
      </SettingsPane>

      <SettingsPane>
        <SettingsGroup
          title={t("helpSettings.support")}
          subtitle={t("helpSettings.logsPanelDesc")}
        >
          <div className="grid gap-3 xl:grid-cols-[1.1fr_0.9fr]">
            <SettingsInfoList items={references} />
            <div className="space-y-2">
              <Button
                type="button"
                size="sm"
                className="w-full rounded-full"
                onClick={() => router.push("/settings/monitor")}
              >
                {t("helpSettings.logsPanel")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full rounded-full"
                onClick={() => router.push("/settings/monitor")}
              >
                {t("helpSettings.systemMonitor")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="w-full rounded-full"
                onClick={() => router.push("/connections")}
              >
                {t("helpSettings.connectionFlow")}
              </Button>
            </div>
          </div>
        </SettingsGroup>
      </SettingsPane>
    </div>
  );
}
