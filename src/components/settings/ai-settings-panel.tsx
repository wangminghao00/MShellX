"use client";

import { useMemo } from "react";
import { Bot, Braces, Cpu, Wrench } from "lucide-react";
import { Textarea } from "@components/ui/input";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane } from "./settings-primitives";
import { useConfigStore } from "@stores/config/use-config-store";
import type { AIAssistantDefaultScope } from "@models/config";
import { useI18n } from "@hooks/app/use-i18n";

const DEFAULT_MODEL_OPTIONS = ["gpt-5", "gpt-5-mini", "gpt-4.1", "custom"];
const DEFAULT_AGENT_OPTIONS = ["default", "planner", "operator", "reviewer"];
const SCOPE_OPTIONS: AIAssistantDefaultScope[] = ["current-page", "workspace", "global"];

function normalizeSkills(raw: string) {
  return Array.from(
    new Set(
      raw
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function toggleSkill(skills: string[], skill: string) {
  return skills.includes(skill)
    ? skills.filter((item) => item !== skill)
    : [...skills, skill];
}

export function AiSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const labels = useMemo(
    () => ({
      title: t("aiSettings.title"),
      subtitle: t("aiSettings.subtitle"),
      enabled: t("aiSettings.enabled"),
      enabledDesc: t("aiSettings.enabledDesc"),
      model: t("aiSettings.model"),
      modelDesc: t("aiSettings.modelDesc"),
      agent: t("aiSettings.agent"),
      agentDesc: t("aiSettings.agentDesc"),
      skills: t("aiSettings.skills"),
      skillsDesc: t("aiSettings.skillsDesc"),
      scope: t("aiSettings.scope"),
      scopeDesc: t("aiSettings.scopeDesc"),
      scopeCurrent: t("aiSettings.scopeCurrent"),
      scopeWorkspace: t("aiSettings.scopeWorkspace"),
      scopeGlobal: t("aiSettings.scopeGlobal"),
      runtime: t("aiSettings.runtime"),
      runtimeEnabled: t("aiSettings.runtimeEnabled"),
      runtimeModel: t("aiSettings.runtimeModel"),
      runtimeAgent: t("aiSettings.runtimeAgent"),
      runtimeSkills: t("aiSettings.runtimeSkills"),
      on: t("aiSettings.on"),
      off: t("aiSettings.off"),
      capabilities: t("aiSettings.capabilities"),
      inspectPage: t("aiSettings.inspectPage"),
      readWhitelistedData: t("aiSettings.readWhitelistedData"),
      applyGuardedChanges: t("aiSettings.applyGuardedChanges"),
      indicators: t("aiSettings.indicators"),
    }),
    [t],
  );

  const scopeLabelMap: Record<AIAssistantDefaultScope, string> = {
    "current-page": labels.scopeCurrent,
    workspace: labels.scopeWorkspace,
    global: labels.scopeGlobal,
  };

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.06fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[1fr_1fr]">
            <SettingsGroup title={labels.model} subtitle={labels.modelDesc}>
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

            <SettingsGroup title={labels.agent} subtitle={labels.agentDesc}>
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
            <SettingsGroup title={labels.skills} subtitle={labels.skillsDesc}>
              <Textarea
                value={config.aiAssistantSkills.join("\n")}
                onChange={(event) => updateConfig({ aiAssistantSkills: normalizeSkills(event.target.value) })}
                className="h-36 resize-y text-xs"
              />
            </SettingsGroup>

            <SettingsGroup title={labels.scope} subtitle={labels.scopeDesc}>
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

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={labels.runtime}>
            <SettingsInfoList
              items={[
                { label: labels.runtimeEnabled, value: config.aiAssistantEnabled ? labels.on : labels.off },
                { label: labels.runtimeModel, value: config.aiAssistantModel },
                { label: labels.runtimeAgent, value: config.aiAssistantAgent },
                { label: labels.runtimeSkills, value: String(config.aiAssistantSkills.length) },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={labels.capabilities}>
            <div className="grid gap-2">
              <SettingsChoice
                active={config.aiAssistantSkills.includes("readPageContent")}
                label="readPageContent"
                description={labels.inspectPage}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleSkill(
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
                description={labels.readWhitelistedData}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleSkill(config.aiAssistantSkills, "readData"),
                  })
                }
                accent="var(--theme-accent-primary)"
              />
              <SettingsChoice
                active={config.aiAssistantSkills.includes("applyChanges")}
                label="applyChanges"
                description={labels.applyGuardedChanges}
                onClick={() =>
                  updateConfig({
                    aiAssistantSkills: toggleSkill(
                      config.aiAssistantSkills,
                      "applyChanges",
                    ),
                  })
                }
                accent="var(--theme-warning)"
              />
            </div>
          </SettingsGroup>

          <SettingsGroup title={labels.indicators}>
            <div className="grid grid-cols-2 gap-2">
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Bot className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">{labels.runtimeEnabled}</div>
              </div>
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Cpu className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">{labels.model}</div>
              </div>
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Braces className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">{labels.agent}</div>
              </div>
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Wrench className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">{labels.skills}</div>
              </div>
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
