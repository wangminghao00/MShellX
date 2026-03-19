"use client";

import { useRouter } from "next/navigation";
import { useLogs } from "@hooks/runtime/use-logs";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane } from "./settings-primitives";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { SettingsToggle } from "./settings-primitives";

export function HelpSettingsPanel() {
  const router = useRouter();
  const { isEnglish } = useI18n();
  const { logs } = useLogs();
  const { config, updateConfig } = useConfigStore();
  const errorCount = logs.filter((item) => item.level === "error").length;
  const warnCount = logs.filter((item) => item.level === "warn").length;
  const serviceState = errorCount > 0 ? (isEnglish ? "Attention" : "需关注") : (isEnglish ? "Healthy" : "正常");

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.06fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[0.94fr_1.06fr]">
            <SettingsGroup title={isEnglish ? "Resources" : "资源"} subtitle={isEnglish ? "Get to docs, tasks and workspace quickly" : "快速进入文档、任务和工作区"}>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
                <SettingsChoice active label={isEnglish ? "Workspace" : "工作区"} description={isEnglish ? "Open runtime workspace" : "打开运行工作区"} onClick={() => router.push("/workspace")} accent="var(--theme-accent-primary)" />
                <SettingsChoice active label={isEnglish ? "Tasks" : "任务"} description={isEnglish ? "Open scheduled tasks" : "打开定时任务"} onClick={() => router.push("/tasks")} accent="var(--theme-accent-secondary)" />
                <SettingsChoice active label={isEnglish ? "AI Settings" : "AI 设置"} description={isEnglish ? "Configure assistant model and skills" : "配置助手模型与技能"} onClick={() => router.push("/settings/ai")} accent="var(--theme-warning)" />
              </div>
            </SettingsGroup>

            <SettingsGroup title={isEnglish ? "Guides" : "指引"} subtitle={isEnglish ? "Quick references for day-to-day operations" : "日常操作的快速参考"}>
              <div className="grid gap-2">
                <SettingsChoice active label={isEnglish ? "Connection Flow" : "连接流程"} description={isEnglish ? "Create, connect and manage sessions" : "创建、连接与管理会话"} onClick={() => router.push("/connections")} accent="var(--theme-accent-primary)" />
                <SettingsChoice active label={isEnglish ? "Terminal Workflow" : "终端工作流"} description={isEnglish ? "Shortcuts, split view and copy/paste" : "快捷键、分屏与复制粘贴"} onClick={() => router.push("/settings/terminal")} accent="var(--theme-success)" />
                <SettingsChoice active label={isEnglish ? "Theme Workflow" : "主题工作流"} description={isEnglish ? "Tune theme and motion" : "调整主题与动效"} onClick={() => router.push("/settings/theme")} accent="var(--theme-warning)" />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-[0.9fr_1.1fr]">
            <SettingsGroup title={isEnglish ? "Shortcuts" : "快捷键"}>
              <SettingsInfoList
                items={[
                  { label: isEnglish ? "Quick Panel" : "快捷面板", value: "Ctrl / Cmd + K" },
                  { label: isEnglish ? "New Terminal" : "新建终端", value: "Ctrl + Shift + T" },
                  { label: isEnglish ? "Split Terminal" : "终端分屏", value: "Ctrl + Shift + D" },
                  { label: isEnglish ? "Clear Terminal" : "清空终端", value: "Ctrl + L" },
                ]}
              />
            </SettingsGroup>

            <SettingsGroup title={isEnglish ? "Support" : "支持"}>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
                <SettingsChoice active label={isEnglish ? "Logs Panel" : "日志面板"} description={isEnglish ? "Open diagnostics surface" : "打开诊断面板"} onClick={() => router.push("/")} accent="var(--theme-success)" />
                <SettingsChoice active label={isEnglish ? "System Monitor" : "系统监控"} description={isEnglish ? "Check live system signals" : "查看实时系统信号"} onClick={() => router.push("/workspace")} accent="var(--theme-info)" />
              </div>
              <div className="mt-2 space-y-2">
                <SettingsToggle label={isEnglish ? "Frontend Logs" : "前端日志"} description={isEnglish ? "Enable application console output" : "启用应用控制台输出"} value={config.frontendLogsEnabled} onToggle={() => updateConfig({ frontendLogsEnabled: !config.frontendLogsEnabled })} />
                <SettingsToggle label={isEnglish ? "Suppress Dev Noise" : "抑制开发噪音"} description={isEnglish ? "Hide Fast Refresh and HMR browser logs" : "隐藏 Fast Refresh 和 HMR 日志"} value={config.suppressDevServerLogs} onToggle={() => updateConfig({ suppressDevServerLogs: !config.suppressDevServerLogs })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={isEnglish ? "Support Status" : "支持状态"}>
            <SettingsInfoList
              items={[
                { label: isEnglish ? "Service" : "服务状态", value: serviceState },
                { label: isEnglish ? "Errors" : "错误数", value: String(errorCount) },
                { label: isEnglish ? "Warnings" : "警告数", value: String(warnCount) },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={isEnglish ? "Reference" : "参考"}>
            <div className="grid gap-2">
              <SettingsChoice active label={isEnglish ? "Knowledge Base" : "知识库"} onClick={() => router.push("/help")} accent="var(--theme-accent-primary)" />
              <SettingsChoice active label={isEnglish ? "Security Notes" : "安全说明"} onClick={() => router.push("/settings/help")} accent="var(--theme-success)" />
              <SettingsChoice active label={isEnglish ? "Operation Guide" : "操作指南"} onClick={() => router.push("/settings/help")} accent="var(--theme-warning)" />
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
