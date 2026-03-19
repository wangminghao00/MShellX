"use client";

import { RefreshCcw, Rocket } from "lucide-react";
import { Button } from "@components/ui/button";
import { useConfigStore } from "@stores/config/use-config-store";
import { useI18n } from "@hooks/app/use-i18n";
import { DEFAULT_CONFIG } from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsToggle } from "./settings-primitives";

export function UpdateSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { isEnglish } = useI18n();

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.02fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2.5">
              <div className="app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] text-[color:var(--theme-accent-primary)]">
                <Rocket className="h-3.5 w-3.5" />
              </div>
              <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">{isEnglish ? "Updates" : "检查更新"}</div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => updateConfig({ updateChannel: DEFAULT_CONFIG.updateChannel, updateAutoCheck: DEFAULT_CONFIG.updateAutoCheck, updateAutoDownload: DEFAULT_CONFIG.updateAutoDownload })} className="app-surface-dense h-7 rounded-full border-[color:var(--theme-border-primary)] px-2.5 text-[color:var(--theme-text-secondary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]">
              <RefreshCcw className="mr-1 h-3.5 w-3.5" />
              {isEnglish ? "Reset" : "重置"}
            </Button>
          </div>

          <div className="grid gap-3 xl:grid-cols-[0.94fr_1.06fr]">
            <SettingsGroup title={isEnglish ? "Release Channel" : "更新通道"} subtitle={isEnglish ? "Choose the release train" : "选择更新发布通道"}>
              <div className="space-y-2">
                <SettingsChoice active={config.updateChannel === "stable"} label={isEnglish ? "Stable" : "稳定版"} description={isEnglish ? "Recommended for daily use" : "适合日常使用"} onClick={() => updateConfig({ updateChannel: "stable" })} accent="var(--theme-success)" />
                <SettingsChoice active={config.updateChannel === "beta"} label={isEnglish ? "Beta" : "测试版"} description={isEnglish ? "Earlier access to new features" : "提前体验新功能"} onClick={() => updateConfig({ updateChannel: "beta" })} accent="var(--theme-warning)" />
              </div>
            </SettingsGroup>

            <SettingsGroup title={isEnglish ? "Automation" : "自动化"} subtitle={isEnglish ? "Control update behavior" : "控制更新行为"}>
              <div className="space-y-2">
                <SettingsToggle label={isEnglish ? "Auto Check" : "自动检查"} value={config.updateAutoCheck} onToggle={() => updateConfig({ updateAutoCheck: !config.updateAutoCheck })} />
                <SettingsToggle label={isEnglish ? "Auto Download" : "自动下载"} value={config.updateAutoDownload} onToggle={() => updateConfig({ updateAutoDownload: !config.updateAutoDownload })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <SettingsGroup title={isEnglish ? "Actions" : "操作"}>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
              <SettingsChoice active label={isEnglish ? "Check Now" : "立即检查"} description={isEnglish ? "Query the latest release metadata" : "查询最新版本信息"} onClick={() => undefined} accent="var(--theme-accent-primary)" />
              <SettingsChoice active label={isEnglish ? "View Changelog" : "查看变更日志"} description={isEnglish ? "Review release notes" : "查看版本更新内容"} onClick={() => undefined} accent="var(--theme-accent-secondary)" />
            </div>
          </SettingsGroup>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={isEnglish ? "Update Status" : "更新状态"}>
            <SettingsInfoList
              items={[
                { label: isEnglish ? "Channel" : "通道", value: config.updateChannel },
                { label: isEnglish ? "Auto Check" : "自动检查", value: config.updateAutoCheck ? (isEnglish ? "On" : "开") : (isEnglish ? "Off" : "关") },
                { label: isEnglish ? "Auto Download" : "自动下载", value: config.updateAutoDownload ? (isEnglish ? "On" : "开") : (isEnglish ? "Off" : "关") },
                { label: isEnglish ? "Current Build" : "当前版本", value: "MShellX Desktop" },
              ]}
            />
          </SettingsGroup>

          <SettingsGroup title={isEnglish ? "Delivery" : "交付"}>
            <div className="grid gap-2">
              <SettingsChoice active label={isEnglish ? "Incremental Package" : "增量包"} onClick={() => undefined} accent="var(--theme-success)" />
              <SettingsChoice active label={isEnglish ? "Integrity Check" : "完整性校验"} onClick={() => undefined} accent="var(--theme-info)" />
              <SettingsChoice active label={isEnglish ? "Rollback Ready" : "支持回滚"} onClick={() => undefined} accent="var(--theme-warning)" />
            </div>
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
