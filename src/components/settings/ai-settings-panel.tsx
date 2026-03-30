"use client";

import { Textarea } from "@components/ui/input";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane } from "./settings-primitives";
import { useConfigStore } from "@stores/config/use-config-store";
import type { AIAssistantDefaultScope } from "@models/config";
import { useI18n } from "@hooks/app/use-i18n";
import { parseDelimitedList, toggleArrayItem } from "@utils/array";

const DEFAULT_MODEL_OPTIONS = ["gpt-5", "gpt-5-mini", "gpt-4.1", "custom"];
const DEFAULT_AGENT_OPTIONS = ["default", "planner", "operator", "reviewer"];
const SCOPE_OPTIONS: AIAssistantDefaultScope[] = ["current-page", "workspace", "global"];

export function AiSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const scopeLabelMap: Record<AIAssistantDefaultScope, string> = {
    "current-page": t("aiSettings.scopeCurrent"),
    workspace: t("aiSettings.scopeWorkspace"),
    global: t("aiSettings.scopeGlobal"),
  };

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.06fr)_320px]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[1fr_1fr]">
            <SettingsGroup title={t("aiSettings.model")} subtitle={t("aiSettings.modelDesc")}>
              <div className="grid gap-2">
                {DEFAULT_MODEL_OPTIONS.map((option) => (
                  <SettingsChoice
                    key={option}
                    active={config.aiAssistantModel === option}
                    label={option}
                    onClick={() => updateConfig({ aiAssistantModel: option })}
                    accent="var(--theme-accent-primary)"
                  />
                ))}
              </div>
            </SettingsGroup>

            <SettingsGroup title={t("aiSettings.agent")} subtitle={t("aiSettings.agentDesc")}>
              <div className="grid gap-2">
                {DEFAULT_AGENT_OPTIONS.map((option) => (
                  <SettingsChoice
                    key={option}
                    active={config.aiAssistantAgent === option}
                    label={option}
                    onClick={() => updateConfig({ aiAssistantAgent: option })}
                    accent="var(--theme-accent-secondary)"
                  />
                ))}
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[1fr_1fr]">
            <SettingsGroup title={t("aiSettings.skills")} subtitle={t("aiSettings.skillsDesc")}>
              <Textarea
                value={config.aiAssistantSkills.join("\n")}
                onChange={(event) =>
                  updateConfig({ aiAssistantSkills: parseDelimitedList(event.target.value) })
                }
                className="h-36 resize-y text-xs"
              />
            </SettingsGroup>

            <SettingsGroup title={t("aiSettings.scope")} subtitle={t("aiSettings.scopeDesc")}>
              <div className="grid gap-2">
                {SCOPE_OPTIONS.map((scope) => (
                  <SettingsChoice
                    key={scope}
                    active={config.aiAssistantDefaultScope === scope}
                    label={scopeLabelMap[scope]}
                    onClick={() => updateConfig({ aiAssistantDefaultScope: scope })}
                    accent="var(--theme-info)"
                  />
                ))}
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:max-h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={t("aiSettings.runtime")}>
            <SettingsInfoList
              items={[
                {
                  label: t("aiSettings.runtimeEnabled"),
                  value: config.aiAssistantEnabled ? t("aiSettings.on") : t("aiSettings.off"),
                },
                { label: t("aiSettings.runtimeModel"), value: config.aiAssistantModel },
                { label: t("aiSettings.runtimeAgent"), value: config.aiAssistantAgent },
                {
                  label: t("aiSettings.runtimeSkills"),
                  value: String(config.aiAssistantSkills.length),
                },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={t("aiSettings.capabilities")}>
            <div className="grid gap-2">
              <SettingsChoice
                active={config.aiAssistantSkills.includes("readPageContent")}
                label="readPageContent"
                description={t("aiSettings.inspectPage")}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleArrayItem(
                      config.aiAssistantSkills,
                      "readPageContent",
                    ),
                  })
                }
                accent="var(--theme-success)"
              />
              <SettingsChoice
                active={config.aiAssistantSkills.includes("readData")}
                label="readData"
                description={t("aiSettings.readWhitelistedData")}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleArrayItem(config.aiAssistantSkills, "readData"),
                  })
                }
                accent="var(--theme-accent-primary)"
              />
              <SettingsChoice
                active={config.aiAssistantSkills.includes("applyChanges")}
                label="applyChanges"
                description={t("aiSettings.applyGuardedChanges")}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleArrayItem(
                      config.aiAssistantSkills,
                      "applyChanges",
                    ),
                  })
                }
                accent="var(--theme-warning)"
              />
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
