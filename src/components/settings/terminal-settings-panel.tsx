"use client";

import { useMemo } from "react";
import { RefreshCcw, TerminalSquare, Minus, Plus } from "lucide-react";
import { Button } from "@components/ui/button";
import { TerminalPreview } from "@components/terminal/terminal-preview";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG, MAX_FONT_SIZE, MIN_FONT_SIZE, type AppConfig } from "@models/config";
import { SettingsChoice, SettingsGroup, SettingsInfoList, SettingsPane, SettingsSlider, SettingsToggle } from "./settings-primitives";

type FontOption = { value: AppConfig["terminalFontFamily"]; label: string; accent: string };
type ColorOption = { value: AppConfig["terminalColorPreset"]; label: string; accent: string };

export function TerminalSettingsPanel() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const fontOptions = useMemo<FontOption[]>(() => [
    { value: "mono", label: t("terminalSettings.mono"), accent: "var(--theme-info)" },
    { value: "system", label: t("terminalSettings.system"), accent: "var(--theme-accent-secondary)" },
    { value: "rounded", label: t("terminalSettings.rounded"), accent: "var(--theme-accent-primary)" },
    { value: "serif", label: t("terminalSettings.serif"), accent: "var(--theme-warning)" },
  ], [t]);

  const colorOptions = useMemo<ColorOption[]>(() => [
    { value: "cyan", label: t("terminalSettings.cyan"), accent: "var(--theme-accent-primary)" },
    { value: "emerald", label: t("terminalSettings.emerald"), accent: "var(--theme-success)" },
    { value: "amber", label: t("terminalSettings.amber"), accent: "var(--theme-warning)" },
  ], [t]);

  const hotkeyPresetOptions = useMemo(
    () => [
      { value: "default" as const, label: t("terminalPanel.defaultPreset") },
      { value: "vscode" as const, label: "VS Code" },
      { value: "iterm" as const, label: "iTerm" },
    ],
    [t],
  );

  const resetTerminal = () => {
    updateConfig({
      terminalFontFamily: DEFAULT_CONFIG.terminalFontFamily,
      terminalFontSize: DEFAULT_CONFIG.terminalFontSize,
      terminalMouseWheelSpeed: DEFAULT_CONFIG.terminalMouseWheelSpeed,
      terminalCopyOnSelect: DEFAULT_CONFIG.terminalCopyOnSelect,
      terminalRightClickPaste: DEFAULT_CONFIG.terminalRightClickPaste,
      terminalHotkeyPreset: DEFAULT_CONFIG.terminalHotkeyPreset,
      terminalHotkeyNewTab: DEFAULT_CONFIG.terminalHotkeyNewTab,
      terminalHotkeySplit: DEFAULT_CONFIG.terminalHotkeySplit,
      terminalHotkeyClear: DEFAULT_CONFIG.terminalHotkeyClear,
      terminalColorPreset: DEFAULT_CONFIG.terminalColorPreset,
    });
  };

  const activeColor = colorOptions.find((item) => item.value === config.terminalColorPreset) ?? colorOptions[0];
  const previewBackgroundStyle = {
    backgroundImage: "linear-gradient(180deg, color-mix(in_srgb,var(--theme-bg-hover)_18%,transparent), transparent)",
  } as const;
  const fontPreviewStyle = {
    fontFamily:
      config.terminalFontFamily === "mono"
        ? "var(--font-ui-mono)"
        : config.terminalFontFamily === "serif"
          ? "var(--font-ui-serif)"
          : config.terminalFontFamily === "rounded"
            ? "var(--font-ui-rounded)"
            : "var(--font-ui-system)",
  } as const;

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_320px] xl:min-h-[calc(100vh-9rem)]">
      <div className="space-y-3 xl:sticky xl:top-0 xl:self-start">
        <SettingsPane>
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2.5">
              <div className="app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] text-[color:var(--theme-accent-primary)]">
                <TerminalSquare className="h-3.5 w-3.5" />
              </div>
              <div className="text-sm font-medium text-[color:var(--theme-text-primary)]">{t("terminalPanel.terminal")}</div>
            </div>
            <Button variant="ghost" size="sm" onClick={resetTerminal} className="app-surface-dense h-7 rounded-full border-[color:var(--theme-border-primary)] px-2.5 text-[color:var(--theme-text-secondary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)] hover:text-[color:var(--theme-text-primary)]">
              <RefreshCcw className="mr-1 h-3.5 w-3.5" />
              {t("terminalPanel.reset")}
            </Button>
          </div>

          <div className="grid gap-3 xl:grid-cols-[0.95fr_1.05fr]">
            <SettingsGroup title={t("terminalSettings.typography")}>
              <div className="space-y-2">
                {fontOptions.map((item) => (
                  <SettingsChoice key={item.value} active={config.terminalFontFamily === item.value} label={item.label} onClick={() => updateConfig({ terminalFontFamily: item.value })} accent={item.accent} />
                ))}
              </div>
              <div className="app-surface-dense mt-2 rounded-xl px-3 py-2.5">
                <div className="mb-2 flex items-center justify-between text-[13px] text-[color:var(--theme-text-primary)]">
                  <span>{t("terminalSettings.fontSize")}</span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => updateConfig({ terminalFontSize: Math.max(MIN_FONT_SIZE, config.terminalFontSize - 1) })} className="app-interactive-surface app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="w-10 text-center">{config.terminalFontSize}px</span>
                    <button type="button" onClick={() => updateConfig({ terminalFontSize: Math.min(MAX_FONT_SIZE, config.terminalFontSize + 1) })} className="app-interactive-surface app-surface-dense flex h-7 w-7 items-center justify-center rounded-lg border-[color:var(--theme-border-primary)] hover:border-[color:var(--theme-border-secondary)] hover:bg-[color:var(--theme-bg-hover)]"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <input type="range" min={MIN_FONT_SIZE} max={MAX_FONT_SIZE} value={config.terminalFontSize} onChange={(e) => updateConfig({ terminalFontSize: Number(e.target.value) })} className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] accent-[color:var(--theme-accent-primary)]" />
              </div>
            </SettingsGroup>

            <SettingsGroup title={t("terminalPanel.behavior")}>
              <div className="space-y-2">
                <SettingsToggle label={t("terminalSettings.copyOnSelect")} value={config.terminalCopyOnSelect} onToggle={() => updateConfig({ terminalCopyOnSelect: !config.terminalCopyOnSelect })} />
                <SettingsToggle label={t("terminalSettings.rightClickPaste")} value={config.terminalRightClickPaste} onToggle={() => updateConfig({ terminalRightClickPaste: !config.terminalRightClickPaste })} />
              </div>
              <div className="mt-2">
                <SettingsSlider label={t("terminalSettings.wheel")} valueLabel={`${config.terminalMouseWheelSpeed}`} min={1} max={10} value={config.terminalMouseWheelSpeed} onChange={(value) => updateConfig({ terminalMouseWheelSpeed: value })} />
              </div>
            </SettingsGroup>
          </div>
        </SettingsPane>

        <SettingsPane>
          <SettingsGroup title={t("terminalPanel.colorAccent")}>
            <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
              {colorOptions.map((item) => (
                <SettingsChoice key={item.value} active={config.terminalColorPreset === item.value} label={item.label} onClick={() => updateConfig({ terminalColorPreset: item.value })} accent={item.accent} />
              ))}
            </div>
          </SettingsGroup>
        </SettingsPane>

        <SettingsPane>
          <SettingsGroup
            title={t("terminalPanel.hotkeys")}
            subtitle={t("terminalPanel.hotkeysDesc")}
          >
            <div className="grid gap-3 xl:grid-cols-[0.9fr_1.1fr]">
              <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                {hotkeyPresetOptions.map((option) => (
                  <SettingsChoice
                    key={option.value}
                    active={config.terminalHotkeyPreset === option.value}
                    label={option.label}
                    onClick={() => updateConfig({ terminalHotkeyPreset: option.value })}
                    accent="var(--theme-info)"
                  />
                ))}
              </div>
              <SettingsInfoList
                items={[
                  { label: t("terminalSettings.newTab"), value: config.terminalHotkeyNewTab },
                  { label: t("terminalSettings.split"), value: config.terminalHotkeySplit },
                  { label: t("terminalSettings.clear"), value: config.terminalHotkeyClear },
                ]}
              />
            </div>
          </SettingsGroup>
        </SettingsPane>
      </div>

      <aside className="app-surface-card self-start rounded-[18px] p-3 xl:h-[calc(100vh-9rem)] xl:overflow-auto">
        <div className="space-y-3">
          <SettingsGroup title={t("terminalPanel.preview")}>
            <div className="app-surface-dense overflow-hidden rounded-[16px] p-3">
              <TerminalPreview backgroundStyle={previewBackgroundStyle} fontFamily={config.terminalFontFamily} fontPreviewStyle={fontPreviewStyle} fontSize={config.terminalFontSize} accentColor={activeColor.accent} />
            </div>
          </SettingsGroup>

          <SettingsGroup title={t("terminalPanel.summary")}>
            <SettingsInfoList
              items={[
                { label: t("theme.font"), value: config.terminalFontFamily },
                { label: t("terminalSettings.fontSize"), value: `${config.terminalFontSize}px` },
                { label: t("terminalSettings.color"), value: activeColor.label },
                { label: t("terminalSettings.wheel"), value: `${config.terminalMouseWheelSpeed}` },
                { label: t("terminalPanel.hotkeys"), value: hotkeyPresetOptions.find((option) => option.value === config.terminalHotkeyPreset)?.label ?? config.terminalHotkeyPreset },
              ]}
            />
          </SettingsGroup>
        </div>
      </aside>
    </div>
  );
}
