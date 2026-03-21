"use client";

import type { CSSProperties } from "react";
import type { AppConfig } from "@models/config";
import { DEFAULT_CONFIG } from "@models/config";
import type { TranslateFn } from "@i18n/messages";

export type ThemePanelKey = "theme" | "config";

export type ThemeOption = {
  value: AppConfig["theme"];
  label: string;
  desc: string;
};

export type FontOption = {
  value: AppConfig["fontFamily"];
  label: string;
  desc: string;
  sample: string;
  previewStyle: CSSProperties;
};

export type AnimationOption = {
  value: AppConfig["animationPreset"];
  label: string;
  desc: string;
};

export function resolveThemeValue(raw: AppConfig["theme"] | undefined): AppConfig["theme"] {
  if (
    raw === "dark" ||
    raw === "light" ||
    raw === "tech-blue" ||
    raw === "high-contrast" ||
    raw === "warm-light" ||
    raw === "cyber-black"
  ) {
    return raw;
  }
  return DEFAULT_CONFIG.theme;
}

export function resolveFontFamilyValue(raw: AppConfig["fontFamily"] | undefined): AppConfig["fontFamily"] {
  if (raw === "system" || raw === "mono" || raw === "serif" || raw === "rounded") return raw;
  return DEFAULT_CONFIG.fontFamily;
}

export function resolveLanguageValue(raw: AppConfig["language"] | undefined): AppConfig["language"] {
  if (raw === "zh-CN" || raw === "zh-TW" || raw === "en-US") return raw;
  return DEFAULT_CONFIG.language;
}

export function buildThemeOptions(t: TranslateFn): ThemeOption[] {
  return [
    { value: "light", label: t("theme.modeLight"), desc: t("theme.modeLightDesc") },
    { value: "dark", label: t("theme.modeDark"), desc: t("theme.modeDarkDesc") },
    { value: "tech-blue", label: t("theme.modeTechBlue"), desc: t("theme.modeTechBlueDesc") },
    { value: "high-contrast", label: t("theme.modeHighContrast"), desc: t("theme.modeHighContrastDesc") },
    { value: "warm-light", label: t("theme.modeWarmLight"), desc: t("theme.modeWarmLightDesc") },
    { value: "cyber-black", label: t("theme.modeCyberBlack"), desc: t("theme.modeCyberBlackDesc") },
  ];
}

export function buildFontOptions(t: TranslateFn): FontOption[] {
  return [
    {
      value: "system",
      label: t("theme.fontSystem"),
      desc: t("theme.fontSystemDesc"),
      sample: t("theme.fontSystemSample"),
      previewStyle: {
        fontFamily: 'var(--font-geist-sans), "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
      },
    },
    {
      value: "rounded",
      label: t("theme.fontRounded"),
      desc: t("theme.fontRoundedDesc"),
      sample: t("theme.fontRoundedSample"),
      previewStyle: {
        fontFamily: '"Nunito", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif',
      },
    },
    {
      value: "serif",
      label: t("theme.fontSerif"),
      desc: t("theme.fontSerifDesc"),
      sample: t("theme.fontSerifSample"),
      previewStyle: {
        fontFamily: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", serif',
      },
    },
    {
      value: "mono",
      label: t("theme.fontMono"),
      desc: t("theme.fontMonoDesc"),
      sample: t("theme.fontMonoSample"),
      previewStyle: {
        fontFamily: 'var(--font-geist-mono), "JetBrains Mono", "Cascadia Mono", "Consolas", monospace',
      },
    },
  ];
}

export function buildAnimationOptions(t: TranslateFn): AnimationOption[] {
  return [
    {
      value: "balanced",
      label: t("theme.animationBalanced"),
      desc: t("theme.animationBalancedDesc"),
    },
    {
      value: "gentle",
      label: t("theme.animationGentle"),
      desc: t("theme.animationGentleDesc"),
    },
    {
      value: "vivid",
      label: t("theme.animationVivid"),
      desc: t("theme.animationVividDesc"),
    },
  ];
}
