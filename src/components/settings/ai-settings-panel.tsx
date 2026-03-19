"use client";

import { useMemo } from "react";
import { Bot, Braces, Cpu, Wrench } from "lucide-react";
import { Textarea } from "@components/ui/input";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane } from "./settings-primitives";
import { useConfigStore } from "@stores/config/use-config-store";
import type { AIAssistantDefaultScope } from "@models/config";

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

export function AiSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const isEnglish = config.language === "en-US";

  const labels = useMemo(
    () => ({
      title: isEnglish ? "AI Assistant Settings" : "AI 助手设置",
      subtitle: isEnglish ? "Configure global assistant model, agent and skills." : "配置全局助手的模型、Agent 与 Skills。",
      enabled: isEnglish ? "Enable AI Assistant" : "启用 AI 助手",
      enabledDesc: isEnglish
        ? "Show draggable global floating entry on every page."
        : "在每个页面显示可拖拽的全局悬浮入口。",
      model: isEnglish ? "Model" : "模型",
      modelDesc: isEnglish ? "Default model used by assistant runtime." : "助手运行时默认使用的模型。",
      agent: isEnglish ? "Agent Profile" : "Agent 配置",
      agentDesc: isEnglish ? "Select planning style and execution behavior." : "选择规划风格与执行行为。",
      skills: isEnglish ? "Skills" : "技能",
      skillsDesc: isEnglish ? "Comma or newline separated tool skills." : "按逗号或换行输入可用技能。",
      scope: isEnglish ? "Default Scope" : "默认作用域",
      scopeDesc: isEnglish ? "Assistant context scope for new sessions." : "新会话默认上下文作用范围。",
      scopeCurrent: isEnglish ? "Current Page" : "当前页面",
      scopeWorkspace: isEnglish ? "Workspace" : "工作区",
      scopeGlobal: isEnglish ? "Global" : "全局",
      runtime: isEnglish ? "Runtime Snapshot" : "运行快照",
      runtimeEnabled: isEnglish ? "Assistant" : "助手状态",
      runtimeModel: isEnglish ? "Model" : "模型",
      runtimeAgent: isEnglish ? "Agent" : "Agent",
      runtimeSkills: isEnglish ? "Skills Count" : "技能数",
      on: isEnglish ? "On" : "开启",
      off: isEnglish ? "Off" : "关闭",
    }),
    [isEnglish]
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

          <SettingsGroup title={isEnglish ? "Capabilities" : "能力"}>
            <div className="grid gap-2">
              <SettingsChoice active label="readPageContent" description={isEnglish ? "Inspect current page content" : "读取当前页面内容"} onClick={() => updateConfig({ aiAssistantSkills: Array.from(new Set([...config.aiAssistantSkills, "readPageContent"])) })} accent="var(--theme-success)" />
              <SettingsChoice active label="readData" description={isEnglish ? "Read whitelisted page data" : "读取白名单数据资源"} onClick={() => updateConfig({ aiAssistantSkills: Array.from(new Set([...config.aiAssistantSkills, "readData"])) })} accent="var(--theme-accent-primary)" />
              <SettingsChoice active label="applyChanges" description={isEnglish ? "Apply guarded write operations" : "执行受控写入操作"} onClick={() => updateConfig({ aiAssistantSkills: Array.from(new Set([...config.aiAssistantSkills, "applyChanges"])) })} accent="var(--theme-warning)" />
            </div>
          </SettingsGroup>

          <SettingsGroup title={isEnglish ? "Indicators" : "状态指示"}>
            <div className="grid grid-cols-2 gap-2">
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Bot className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">Assistant</div>
              </div>
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Cpu className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">{labels.model}</div>
              </div>
              <div className="app-surface-dense rounded-xl p-3 text-center">
                <Braces className="mx-auto h-4 w-4 text-[color:var(--theme-accent-primary)]" />
                <div className="mt-1 text-[11px] text-[color:var(--theme-text-secondary)]">Agent</div>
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

