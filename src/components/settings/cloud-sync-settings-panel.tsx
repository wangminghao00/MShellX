"use client";

import { Cloud, RefreshCcw } from "lucide-react";
import { Button } from "@components/ui/button";
import { useConfigStore } from "@stores/config/use-config-store";
import { useI18n } from "@hooks/app/use-i18n";
import { DEFAULT_CONFIG } from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsToggle } from "./settings-primitives";

export function CloudSyncSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { isEnglish } = useI18n();

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.08fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2.5">
              <div className="app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] text-[color:var(--theme-accent-primary)]">
                <Cloud className="h-3.5 w-3.5" />
              </div>
              <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">{isEnglish ? "Cloud Sync" : "云端同步"}</div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => updateConfig({ cloudSyncEnabled: DEFAULT_CONFIG.cloudSyncEnabled, cloudSyncProvider: DEFAULT_CONFIG.cloudSyncProvider, cloudSyncAutoSync: DEFAULT_CONFIG.cloudSyncAutoSync, cloudSyncEncrypt: DEFAULT_CONFIG.cloudSyncEncrypt, cloudSyncInterval: DEFAULT_CONFIG.cloudSyncInterval, cloudSyncConflictStrategy: DEFAULT_CONFIG.cloudSyncConflictStrategy })} className="app-surface-dense h-7 rounded-full border-[color:var(--theme-border-primary)] px-2.5 text-[color:var(--theme-text-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]">
              <RefreshCcw className="mr-1 h-3.5 w-3.5" />
              {isEnglish ? "Reset" : "重置"}
            </Button>
          </div>

          <div className="grid gap-3 xl:grid-cols-[0.9fr_1.1fr]">
            <SettingsGroup title={isEnglish ? "Provider" : "同步源"} subtitle={isEnglish ? "Select a remote provider" : "选择远端同步提供方"}>
              <div className="space-y-2">
                <SettingsChoice active={config.cloudSyncProvider === "github"} label="GitHub" description={isEnglish ? "Config and workspace snapshots" : "配置与工作区快照"} onClick={() => updateConfig({ cloudSyncProvider: "github" })} accent="var(--theme-accent-primary)" />
                <SettingsChoice active={config.cloudSyncProvider === "icloud"} label="iCloud" description={isEnglish ? "Apple ecosystem sync" : "Apple 生态同步"} onClick={() => updateConfig({ cloudSyncProvider: "icloud" })} accent="var(--theme-accent-secondary)" />
                <SettingsChoice active={config.cloudSyncProvider === "webdav"} label="WebDAV" description={isEnglish ? "Self-hosted storage" : "自托管存储"} onClick={() => updateConfig({ cloudSyncProvider: "webdav" })} accent="var(--theme-success)" />
              </div>
            </SettingsGroup>

            <SettingsGroup title={isEnglish ? "Policy" : "策略"} subtitle={isEnglish ? "Control sync timing and safety" : "控制同步时机与安全策略"}>
              <div className="space-y-2">
                <SettingsToggle label={isEnglish ? "Enable Sync" : "启用同步"} value={config.cloudSyncEnabled} onToggle={() => updateConfig({ cloudSyncEnabled: !config.cloudSyncEnabled })} />
                <SettingsToggle label={isEnglish ? "Auto Sync" : "自动同步"} value={config.cloudSyncAutoSync} onToggle={() => updateConfig({ cloudSyncAutoSync: !config.cloudSyncAutoSync })} />
                <SettingsToggle label={isEnglish ? "Encrypt Payloads" : "加密同步内容"} value={config.cloudSyncEncrypt} onToggle={() => updateConfig({ cloudSyncEncrypt: !config.cloudSyncEncrypt })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <div className="grid gap-3 xl:grid-cols-2">
            <SettingsGroup title={isEnglish ? "Interval" : "同步间隔"}>
              <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-3">
                {[15, 30, 60].map((value) => (
                  <SettingsChoice key={value} active={config.cloudSyncInterval === value} label={`${value}m`} onClick={() => updateConfig({ cloudSyncInterval: value as 15 | 30 | 60 })} />
                ))}
              </div>
            </SettingsGroup>

            <SettingsGroup title={isEnglish ? "Conflict" : "冲突处理"}>
              <div className="space-y-2">
                <SettingsChoice active={config.cloudSyncConflictStrategy === "manual"} label={isEnglish ? "Manual Review" : "手动处理"} onClick={() => updateConfig({ cloudSyncConflictStrategy: "manual" })} />
                <SettingsChoice active={config.cloudSyncConflictStrategy === "local-first"} label={isEnglish ? "Prefer Local" : "本地优先"} onClick={() => updateConfig({ cloudSyncConflictStrategy: "local-first" })} />
                <SettingsChoice active={config.cloudSyncConflictStrategy === "remote-first"} label={isEnglish ? "Prefer Remote" : "远端优先"} onClick={() => updateConfig({ cloudSyncConflictStrategy: "remote-first" })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={isEnglish ? "Sync Status" : "同步状态"}>
            <SettingsInfoList
              items={[
                { label: isEnglish ? "State" : "状态", value: config.cloudSyncEnabled ? (isEnglish ? "Enabled" : "已启用") : (isEnglish ? "Disabled" : "已关闭") },
                { label: isEnglish ? "Provider" : "提供方", value: config.cloudSyncProvider },
                { label: isEnglish ? "Auto" : "自动", value: config.cloudSyncAutoSync ? (isEnglish ? "On" : "开") : (isEnglish ? "Off" : "关") },
                { label: isEnglish ? "Encrypt" : "加密", value: config.cloudSyncEncrypt ? (isEnglish ? "On" : "开") : (isEnglish ? "Off" : "关") },
              ]}
            />
          </SettingsGroup>
          <SettingsGroup title={isEnglish ? "Workspace Scope" : "同步范围"}>
            <div className="grid gap-2">
              <SettingsChoice active label={isEnglish ? "Connections" : "连接配置"} onClick={() => undefined} accent="var(--theme-accent-primary)" />
              <SettingsChoice active label={isEnglish ? "Theme / Preferences" : "主题与偏好"} onClick={() => undefined} accent="var(--theme-accent-secondary)" />
              <SettingsChoice active label={isEnglish ? "Tasks / Scripts" : "任务与脚本"} onClick={() => undefined} accent="var(--theme-success)" />
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
