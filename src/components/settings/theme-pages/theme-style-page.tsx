"use client";

import { CheckCircle2, Eye, Flame, Moon, Sun, Type, Zap } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { MAX_FONT_SIZE, MIN_FONT_SIZE, normalizeFontSize } from "@models/config";
import { cn } from "@utils/cn";
import { buildFontOptions, buildThemeOptions, resolveFontFamilyValue, resolveThemeValue } from "./theme-shared";

export function ThemeStylePage() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const theme = resolveThemeValue(config.theme);
  const fontFamily = resolveFontFamilyValue(config.fontFamily);
  const fontSize = normalizeFontSize(config.fontSize);

  const themeOptions = useMemo(() => buildThemeOptions(t), [t]);
  const fontOptions = useMemo(() => buildFontOptions(t), [t]);

  const getThemeIcon = (value: string) => {
    switch (value) {
      case "light":
        return <Sun className="settings-choice-icon h-4 w-4" />;
      case "dark":
        return <Moon className="settings-choice-icon h-4 w-4" />;
      case "tech-blue":
        return <Zap className="settings-choice-icon h-4 w-4" />;
      case "high-contrast":
        return <Eye className="settings-choice-icon h-4 w-4" />;
      case "warm-light":
        return <Flame className="settings-choice-icon h-4 w-4" />;
      case "cyber-black":
        return <Zap className="settings-choice-icon h-4 w-4" />;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      <section className="app-surface-card app-tech-panel settings-card rounded-xl p-4">
        <h4 className="settings-section-title mb-3 flex items-center gap-2 text-sm font-semibold">
          <Sun className="settings-field-icon h-4 w-4" />
          {t("theme.modeTitle")}
        </h4>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {themeOptions.map((option) => (
            <Button
              key={option.value}
              variant="ghost"
              onClick={() => updateConfig({ theme: option.value })}
              className={cn(
                "settings-choice app-tech-row h-auto flex-col items-start rounded-xl border p-3 text-left",
                theme === option.value ? "settings-choice-active" : ""
              )}
            >
              <div className="settings-option-head flex w-full items-center gap-2 text-sm">
                {getThemeIcon(option.value)}
                <span>{option.label}</span>
                {theme === option.value ? <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-[color:var(--theme-success)]" /> : null}
              </div>
              <p className="settings-choice-desc mt-1 text-xs">{option.desc}</p>
            </Button>
          ))}
        </div>
      </section>

      <section className="app-surface-card app-tech-panel settings-card rounded-xl p-4">
        <h4 className="settings-section-title mb-3 flex items-center gap-2 text-sm font-semibold">
          <Type className="settings-field-icon h-4 w-4" />
          {t("theme.font")}
        </h4>
        <div className="grid gap-2 sm:grid-cols-2">
          {fontOptions.map((option) => (
            <Button
              key={option.value}
              variant="ghost"
              onClick={() => updateConfig({ fontFamily: option.value })}
              className={cn(
                "settings-choice app-tech-row h-auto flex-col items-start rounded-xl border p-3 text-left",
                fontFamily === option.value ? "settings-choice-active" : ""
              )}
              style={option.previewStyle}
            >
              <div className="settings-option-head flex w-full items-center gap-2 text-sm">
                <span>{option.label}</span>
                {fontFamily === option.value ? <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-[color:var(--theme-success)]" /> : null}
              </div>
              <p className="settings-choice-desc mt-1 text-[0.6875rem]">{option.desc}</p>
              <p className="settings-choice-sample mt-2 text-xs">{option.sample}</p>
            </Button>
          ))}
        </div>

        <div className="mt-4">
          <label className="settings-field-label mb-2 block text-sm">{t("theme.fontSize")}</label>
          <input
            type="range"
            min={MIN_FONT_SIZE}
            max={MAX_FONT_SIZE}
            value={fontSize}
            onChange={(event) => updateConfig({ fontSize: normalizeFontSize(Number(event.target.value)) })}
            className="w-full accent-[var(--app-terminal-accent)]"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="settings-field-hint text-xs">
              {t("theme.fontSizeRange", { min: MIN_FONT_SIZE, max: MAX_FONT_SIZE })}
            </p>
            <span className="settings-field-label text-sm font-semibold">{fontSize}px</span>
          </div>
        </div>
      </section>
    </div>
  );
}
