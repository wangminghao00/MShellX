export const THEME_PRESETS = ["light", "dark", "tech-blue", "high-contrast", "warm-light", "cyber-black"] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export const ANIMATION_PRESETS = ["none", "gentle", "balanced", "vivid", "bouncy", "elastic"] as const;
export type AnimationPreset = (typeof ANIMATION_PRESETS)[number];

export const SHELL_BACKGROUND_PRESETS = [
  "scene-light-atlas",
  "scene-dark-nocturne",
  "scene-tech-blue-signal",
  "scene-high-contrast-beacon",
  "scene-warm-light-ember",
  "scene-cyber-black-grid",
  "custom",
] as const;
export type ShellBackgroundPreset = (typeof SHELL_BACKGROUND_PRESETS)[number];

export const TERMINAL_BACKGROUND_MODES = ["preset", "custom-image"] as const;
export type TerminalBackgroundMode = (typeof TERMINAL_BACKGROUND_MODES)[number];

export const TERMINAL_BACKGROUND_PRESETS = [
  "graphite",
  "midnight",
  "forest",
  "ocean",
  "violet",
  "slate",
  "carbon",
  "aurora",
  "ember",
  "polar",
] as const;
export type TerminalBackgroundPreset = (typeof TERMINAL_BACKGROUND_PRESETS)[number];

export const MONITOR_REFRESH_INTERVALS = [1000, 2000, 5000, 10000] as const;
export type MonitorRefreshInterval = (typeof MONITOR_REFRESH_INTERVALS)[number];

export const HOVER_EFFECT_PRESETS = ["none", "lift", "glow", "tilt"] as const;
export type HoverEffectPreset = (typeof HOVER_EFFECT_PRESETS)[number];

export const ACCENT_TONE_PRESETS = ["theme", "blue", "violet", "emerald", "amber", "rose"] as const;
export type AccentTonePreset = (typeof ACCENT_TONE_PRESETS)[number];

export const SHADOW_DEPTH_PRESETS = ["soft", "balanced", "strong"] as const;
export type ShadowDepthPreset = (typeof SHADOW_DEPTH_PRESETS)[number];

export const GRID_INTENSITY_PRESETS = ["off", "subtle", "balanced", "strong"] as const;
export type GridIntensityPreset = (typeof GRID_INTENSITY_PRESETS)[number];

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 24;

export interface AppConfig {
  theme: ThemePreset;
  language: "zh-CN" | "zh-TW" | "en-US";
  fontFamily: "system" | "mono" | "serif" | "rounded";
  fontSize: number;
  terminalFontFamily: "system" | "mono" | "serif" | "rounded";
  terminalFontSize: number;
  motionEnabled: boolean;
  animationPreset: AnimationPreset;
  hoverEffectPreset: HoverEffectPreset;
  accentTonePreset: AccentTonePreset;
  surfaceOpacity: number;
  shadowDepthPreset: ShadowDepthPreset;
  gridIntensityPreset: GridIntensityPreset;
  shellBackgroundPreset: ShellBackgroundPreset;
  shellBackgroundImage: string | null;
  terminalMouseWheelSpeed: number;
  terminalCopyOnSelect: boolean;
  terminalRightClickPaste: boolean;
  terminalForegroundColor: string;
  terminalBackgroundMode: TerminalBackgroundMode;
  terminalBackgroundPreset: TerminalBackgroundPreset;
  terminalBackgroundImagePath: string | null;
  defaultDownloadPath: string;
  lowPerfMode: boolean;
  monitorRefreshInterval: MonitorRefreshInterval;
  aiAssistantEnabled: boolean;
}
