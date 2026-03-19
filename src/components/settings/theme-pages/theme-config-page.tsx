"use client";

import { CheckCircle2, SlidersHorizontal, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";
import { useConfigStore } from "@stores/config/use-config-store";
import { normalizeAnimationPreset } from "@models/config";
import { cn } from "@utils/cn";
import { buildAnimationOptions } from "./theme-shared";

export function ThemeConfigPage() {
  const { config, updateConfig } = useConfigStore();
  const { t } = useI18n();

  const animationPreset = normalizeAnimationPreset(config.animationPreset);
  const motionEnabled = config.motionEnabled;
  const animationOptions = useMemo(() => buildAnimationOptions(t), [t]);

  return (
    <div className="space-y-4">
      <section className="app-surface-card app-tech-panel settings-card rounded-xl p-4">
        <h4 className="settings-section-title mb-3 flex items-center gap-2 text-sm font-semibold">
          <SlidersHorizontal className="settings-field-icon h-4 w-4" />
          {t("theme.motion")}
        </h4>
        <p className="settings-section-hint mb-3 text-xs">{t("theme.motionDesc")}</p>

        <div className="grid gap-2">
          <Button
            variant="ghost"
            onClick={() => updateConfig({ motionEnabled: !motionEnabled })}
            className="settings-toggle-btn flex h-auto items-center justify-between rounded-lg border px-3 py-2 text-sm"
          >
            <span>{t("theme.motion")}</span>
            <span className={motionEnabled ? "settings-status-pill-on px-2 py-0.5 text-xs" : "settings-status-pill-off px-2 py-0.5 text-xs"}>
              {motionEnabled ? t("theme.motionOn") : t("theme.motionOff")}
            </span>
          </Button>
        </div>
      </section>

      <section className="app-surface-card app-tech-panel settings-card rounded-xl p-4">
        <h4 className="settings-section-title mb-3 flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="settings-field-icon h-4 w-4" />
          {t("theme.animation")}
        </h4>
        <p className="settings-section-hint mb-3 text-xs">{t("theme.animationHint")}</p>
        <div className="grid gap-2 md:grid-cols-3">
          {animationOptions.map((option) => (
            <Button
              key={option.value}
              variant="ghost"
              onClick={() => {
                const nextAnimationPreset = normalizeAnimationPreset(option.value);
                updateConfig({
                  animationPreset: nextAnimationPreset,
                  motionEnabled: nextAnimationPreset !== "none",
                });
              }}
              className={cn(
                "settings-choice app-tech-row h-auto flex-col items-start rounded-lg border p-2.5 text-left",
                animationPreset === option.value ? "settings-choice-active" : ""
              )}
            >
              <div className="settings-option-head flex w-full items-center gap-2 text-sm">
                <span>{option.label}</span>
                {animationPreset === option.value ? <CheckCircle2 className="ml-auto h-3.5 w-3.5 text-[color:var(--theme-success)]" /> : null}
              </div>
              <p className="settings-choice-desc mt-1 text-[0.6875rem]">{option.desc}</p>
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
