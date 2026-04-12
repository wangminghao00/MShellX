import type { AppConfig, ShellBackgroundPreset, ThemePreset } from "./schema";

export const THEME_MATCHED_SHELL_BACKGROUNDS = {
  light: "scene-light-atlas",
  dark: "scene-dark-nocturne",
  "tech-blue": "scene-tech-blue-signal",
  "high-contrast": "scene-high-contrast-beacon",
  "warm-light": "scene-warm-light-ember",
  "cyber-black": "scene-cyber-black-grid",
} as const satisfies Record<ThemePreset, Exclude<ShellBackgroundPreset, "custom">>;

export const DEFAULT_CONFIG: AppConfig = {
  theme: "warm-light",
  language: "zh-CN",
  fontFamily: "system",
  fontSize: 16,
  terminalFontFamily: "system",
  terminalFontSize: 16,
  motionEnabled: true,
  animationPreset: "balanced",
  hoverEffectPreset: "lift",
  accentTonePreset: "theme",
  surfaceOpacity: 72,
  shadowDepthPreset: "balanced",
  gridIntensityPreset: "balanced",
  shellBackgroundPreset: "scene-warm-light-ember",
  shellBackgroundImage: null,
  terminalMouseWheelSpeed: 5,
  terminalCopyOnSelect: true,
  terminalRightClickPaste: false,
  terminalForegroundColor: "#d6e8ff",
  terminalBackgroundMode: "preset",
  terminalBackgroundPreset: "graphite",
  terminalBackgroundImagePath: null,
  defaultDownloadPath: "",
  lowPerfMode: false,
  monitorRefreshInterval: 5000,
  aiAssistantEnabled: true,
};
