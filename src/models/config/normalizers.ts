import { DEFAULT_CONFIG, THEME_MATCHED_SHELL_BACKGROUNDS } from "./defaults";
import {
  ACCENT_TONE_PRESETS,
  AI_ASSISTANT_DEFAULT_SCOPES,
  ANIMATION_PRESETS,
  DESKTOP_COLOR_DEPTH_OPTIONS,
  DESKTOP_FPS_OPTIONS,
  DESKTOP_QUALITY_OPTIONS,
  GRID_INTENSITY_PRESETS,
  HOVER_EFFECT_PRESETS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  MONITOR_REFRESH_INTERVALS,
  SHADOW_DEPTH_PRESETS,
  SHELL_BACKGROUND_PRESETS,
  TERMINAL_COLOR_PRESETS,
  TERMINAL_HOTKEY_PRESETS,
  THEME_PRESETS,
  type AIAssistantDefaultScope,
  type AccentTonePreset,
  type AppConfig,
  type AnimationPreset,
  type DesktopColorDepth,
  type DesktopFps,
  type DesktopQuality,
  type GridIntensityPreset,
  type HoverEffectPreset,
  type MonitorRefreshInterval,
  type ShadowDepthPreset,
  type ShellBackgroundPreset,
  type TerminalColorPreset,
  type TerminalHotkeyPreset,
  type ThemePreset,
} from "./schema";

export function normalizeFontSize(raw: unknown): number {
  const legacyMap: Record<string, number> = {
    small: 14,
    medium: 16,
    large: 18,
  };
  const clamp = (value: number) => Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, value));

  if (typeof raw === "number" && Number.isFinite(raw)) {
    return clamp(Math.round(raw));
  }
  if (typeof raw === "string") {
    const legacy = legacyMap[raw];
    if (legacy !== undefined) {
      return legacy;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return clamp(Math.round(parsed));
    }
  }
  return DEFAULT_CONFIG.fontSize;
}

export function normalizeTerminalFontSize(raw: unknown): number {
  return normalizeFontSize(raw);
}

export function normalizeAnimationPreset(raw: unknown): AnimationPreset {
  if (typeof raw === "string" && ANIMATION_PRESETS.includes(raw as AnimationPreset)) {
    return raw as AnimationPreset;
  }
  return DEFAULT_CONFIG.animationPreset;
}

export function normalizeShellBackgroundPreset(raw: unknown): ShellBackgroundPreset {
  if (typeof raw === "string" && SHELL_BACKGROUND_PRESETS.includes(raw as ShellBackgroundPreset)) {
    return raw as ShellBackgroundPreset;
  }
  return DEFAULT_CONFIG.shellBackgroundPreset;
}

export function normalizeShellBackgroundImage(raw: unknown): string | null {
  if (typeof raw !== "string") return DEFAULT_CONFIG.shellBackgroundImage;
  const normalized = raw.trim();
  if (!normalized) return null;
  if (normalized.startsWith("data:image/")) return normalized;
  return null;
}

export function normalizeTerminalMouseWheelSpeed(raw: unknown): number {
  const value = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : DEFAULT_CONFIG.terminalMouseWheelSpeed;
  return Math.max(1, Math.min(10, value));
}

export function normalizeTerminalHotkeyPreset(raw: unknown): TerminalHotkeyPreset {
  if (typeof raw === "string" && TERMINAL_HOTKEY_PRESETS.includes(raw as TerminalHotkeyPreset)) {
    return raw as TerminalHotkeyPreset;
  }
  return DEFAULT_CONFIG.terminalHotkeyPreset;
}

export function normalizeTerminalColorPreset(raw: unknown): TerminalColorPreset {
  if (typeof raw === "string" && TERMINAL_COLOR_PRESETS.includes(raw as TerminalColorPreset)) {
    return raw as TerminalColorPreset;
  }
  return DEFAULT_CONFIG.terminalColorPreset;
}

export function normalizeMonitorRefreshInterval(raw: unknown): MonitorRefreshInterval {
  if (typeof raw === "number" && MONITOR_REFRESH_INTERVALS.includes(raw as MonitorRefreshInterval)) {
    return raw as MonitorRefreshInterval;
  }
  if (raw === 1 || raw === 2 || raw === 5 || raw === 10) {
    return (raw * 1000) as MonitorRefreshInterval;
  }
  return DEFAULT_CONFIG.monitorRefreshInterval;
}

export function normalizeDesktopFps(raw: unknown): DesktopFps {
  if (
    raw === "auto" ||
    (typeof raw === "number" && DESKTOP_FPS_OPTIONS.includes(raw as DesktopFps))
  ) {
    return raw as DesktopFps;
  }
  return DEFAULT_CONFIG.desktopFPS;
}

export function normalizeDesktopQuality(raw: unknown): DesktopQuality {
  if (
    typeof raw === "string" &&
    DESKTOP_QUALITY_OPTIONS.includes(raw as DesktopQuality)
  ) {
    return raw as DesktopQuality;
  }
  return DEFAULT_CONFIG.desktopQuality;
}

export function normalizeDesktopColorDepth(raw: unknown): DesktopColorDepth {
  if (
    typeof raw === "string" &&
    DESKTOP_COLOR_DEPTH_OPTIONS.includes(raw as DesktopColorDepth)
  ) {
    return raw as DesktopColorDepth;
  }
  return DEFAULT_CONFIG.desktopColorDepth;
}

export function getThemeMatchedShellBackground(theme: ThemePreset): Exclude<ShellBackgroundPreset, "custom"> {
  return THEME_MATCHED_SHELL_BACKGROUNDS[theme];
}

export function normalizeHoverEffectPreset(raw: unknown): HoverEffectPreset {
  if (typeof raw === "string" && HOVER_EFFECT_PRESETS.includes(raw as HoverEffectPreset)) {
    return raw as HoverEffectPreset;
  }
  return DEFAULT_CONFIG.hoverEffectPreset;
}

export function normalizeAccentTonePreset(raw: unknown): AccentTonePreset {
  if (typeof raw === "string" && ACCENT_TONE_PRESETS.includes(raw as AccentTonePreset)) {
    return raw as AccentTonePreset;
  }
  return DEFAULT_CONFIG.accentTonePreset;
}

export function normalizeSurfaceOpacity(raw: unknown): number {
  const value = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : DEFAULT_CONFIG.surfaceOpacity;
  return Math.max(40, Math.min(96, value));
}

export function normalizeShadowDepthPreset(raw: unknown): ShadowDepthPreset {
  if (typeof raw === "string" && SHADOW_DEPTH_PRESETS.includes(raw as ShadowDepthPreset)) {
    return raw as ShadowDepthPreset;
  }
  return DEFAULT_CONFIG.shadowDepthPreset;
}

export function normalizeGridIntensityPreset(raw: unknown): GridIntensityPreset {
  if (typeof raw === "string" && GRID_INTENSITY_PRESETS.includes(raw as GridIntensityPreset)) {
    return raw as GridIntensityPreset;
  }
  return DEFAULT_CONFIG.gridIntensityPreset;
}

export function normalizeAIAssistantDefaultScope(raw: unknown): AIAssistantDefaultScope {
  if (typeof raw === "string" && AI_ASSISTANT_DEFAULT_SCOPES.includes(raw as AIAssistantDefaultScope)) {
    return raw as AIAssistantDefaultScope;
  }
  return DEFAULT_CONFIG.aiAssistantDefaultScope;
}

export function normalizeAIAssistantSkills(raw: unknown): string[] {
  if (!Array.isArray(raw)) return DEFAULT_CONFIG.aiAssistantSkills;
  const next = raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  if (next.length === 0) {
    return DEFAULT_CONFIG.aiAssistantSkills;
  }
  return Array.from(new Set(next));
}

export function resolveEffectiveMotionEnabled(config: {
  motionEnabled?: unknown;
  lowPerfMode?: unknown;
}) {
  const motionEnabled =
    typeof config.motionEnabled === "boolean"
      ? config.motionEnabled
      : DEFAULT_CONFIG.motionEnabled;
  return motionEnabled && !config.lowPerfMode;
}

export function resolveEffectiveMonitorRefreshInterval(
  intervalRaw: unknown,
  lowPerfModeRaw: unknown,
): MonitorRefreshInterval {
  const interval = normalizeMonitorRefreshInterval(intervalRaw);
  if (!lowPerfModeRaw) {
    return interval;
  }
  return 10000;
}

export function resolveEffectiveDesktopFps(config: {
  desktopFPS?: unknown;
  lowPerfMode?: unknown;
}) {
  if (config.lowPerfMode) {
    return 15 as Extract<DesktopFps, number>;
  }
  const desktopFPS = normalizeDesktopFps(config.desktopFPS);
  if (desktopFPS === "auto") {
    return 30;
  }
  return desktopFPS;
}

export function resolveEffectiveDesktopQuality(config: {
  desktopQuality?: unknown;
  lowPerfMode?: unknown;
}): DesktopQuality {
  if (config.lowPerfMode) {
    return "low";
  }
  return normalizeDesktopQuality(config.desktopQuality);
}

export function resolveDesktopPerformanceProfile(config: {
  desktopQuality?: unknown;
  desktopColorDepth?: unknown;
  lowPerfMode?: unknown;
}) {
  const quality = resolveEffectiveDesktopQuality(config);
  const colorDepth = resolveEffectiveDesktopColorDepth(config);

  if (quality === "high" && colorDepth === "full") {
    return "lan1080p60" as const;
  }
  if (quality === "high") {
    return "qhd60" as const;
  }
  return "wanBalanced" as const;
}

export function resolveEffectiveDesktopColorDepth(config: {
  desktopColorDepth?: unknown;
  lowPerfMode?: unknown;
}): Exclude<DesktopColorDepth, "auto"> {
  if (config.lowPerfMode) {
    return "medium";
  }
  const depth = normalizeDesktopColorDepth(config.desktopColorDepth);
  if (depth === "auto") {
    return "full";
  }
  return depth;
}

function normalizeFontFamily(raw: unknown): AppConfig["fontFamily"] {
  return raw === "system" || raw === "mono" || raw === "serif" || raw === "rounded"
    ? raw
    : DEFAULT_CONFIG.fontFamily;
}

function normalizeLanguage(raw: unknown): AppConfig["language"] {
  return raw === "zh-CN" || raw === "zh-TW" || raw === "en-US"
    ? raw
    : DEFAULT_CONFIG.language;
}

function normalizeThemePreset(raw: unknown): ThemePreset {
  return typeof raw === "string" && THEME_PRESETS.includes(raw as ThemePreset)
    ? (raw as ThemePreset)
    : DEFAULT_CONFIG.theme;
}

function normalizeBoolean(raw: unknown, fallback: boolean) {
  return typeof raw === "boolean" ? raw : fallback;
}

function normalizeString(raw: unknown, fallback: string) {
  return typeof raw === "string" ? raw : fallback;
}

function normalizeVncAppPreferences(
  value: unknown,
): Record<string, string | number | boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const next: Record<string, string | number | boolean> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!key.trim()) {
      continue;
    }
    if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
      next[key] = raw;
    }
  }
  return next;
}

export function normalizePersistedAppConfig(raw: unknown): AppConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return DEFAULT_CONFIG;
  }

  const input = raw as Partial<AppConfig>;

  return {
    ...DEFAULT_CONFIG,
    theme: normalizeThemePreset(input.theme),
    language: normalizeLanguage(input.language),
    fontFamily: normalizeFontFamily(input.fontFamily),
    fontSize: normalizeFontSize(input.fontSize),
    terminalFontFamily: normalizeFontFamily(input.terminalFontFamily),
    terminalFontSize: normalizeTerminalFontSize(input.terminalFontSize),
    motionEnabled: normalizeBoolean(input.motionEnabled, DEFAULT_CONFIG.motionEnabled),
    animationPreset: normalizeAnimationPreset(input.animationPreset),
    hoverEffectPreset: normalizeHoverEffectPreset(input.hoverEffectPreset),
    accentTonePreset: normalizeAccentTonePreset(input.accentTonePreset),
    surfaceOpacity: normalizeSurfaceOpacity(input.surfaceOpacity),
    shadowDepthPreset: normalizeShadowDepthPreset(input.shadowDepthPreset),
    gridIntensityPreset: normalizeGridIntensityPreset(input.gridIntensityPreset),
    shellBackgroundPreset: normalizeShellBackgroundPreset(input.shellBackgroundPreset),
    shellBackgroundImage: normalizeShellBackgroundImage(input.shellBackgroundImage),
    terminalMouseWheelSpeed: normalizeTerminalMouseWheelSpeed(input.terminalMouseWheelSpeed),
    terminalCopyOnSelect: normalizeBoolean(input.terminalCopyOnSelect, DEFAULT_CONFIG.terminalCopyOnSelect),
    terminalRightClickPaste: normalizeBoolean(input.terminalRightClickPaste, DEFAULT_CONFIG.terminalRightClickPaste),
    terminalHotkeyPreset: normalizeTerminalHotkeyPreset(input.terminalHotkeyPreset),
    terminalHotkeyNewTab: normalizeString(input.terminalHotkeyNewTab, DEFAULT_CONFIG.terminalHotkeyNewTab),
    terminalHotkeySplit: normalizeString(input.terminalHotkeySplit, DEFAULT_CONFIG.terminalHotkeySplit),
    terminalHotkeyClear: normalizeString(input.terminalHotkeyClear, DEFAULT_CONFIG.terminalHotkeyClear),
    terminalColorPreset: normalizeTerminalColorPreset(input.terminalColorPreset),
    defaultDownloadPath: normalizeString(input.defaultDownloadPath, DEFAULT_CONFIG.defaultDownloadPath),
    lowPerfMode: normalizeBoolean(input.lowPerfMode, DEFAULT_CONFIG.lowPerfMode),
    monitorRefreshInterval: normalizeMonitorRefreshInterval(input.monitorRefreshInterval),
    monitorShowNetworkChart: normalizeBoolean(input.monitorShowNetworkChart, DEFAULT_CONFIG.monitorShowNetworkChart),
    monitorShowProcessList: normalizeBoolean(input.monitorShowProcessList, DEFAULT_CONFIG.monitorShowProcessList),
    desktopFPS: normalizeDesktopFps(input.desktopFPS),
    desktopQuality: normalizeDesktopQuality(input.desktopQuality),
    desktopColorDepth: normalizeDesktopColorDepth(input.desktopColorDepth),
    vncAppPreferences: normalizeVncAppPreferences(input.vncAppPreferences),
    aiAssistantEnabled: normalizeBoolean(input.aiAssistantEnabled, DEFAULT_CONFIG.aiAssistantEnabled),
    aiAssistantModel: normalizeString(input.aiAssistantModel, DEFAULT_CONFIG.aiAssistantModel),
    aiAssistantAgent: normalizeString(input.aiAssistantAgent, DEFAULT_CONFIG.aiAssistantAgent),
    aiAssistantSkills: normalizeAIAssistantSkills(input.aiAssistantSkills),
    aiAssistantDefaultScope: normalizeAIAssistantDefaultScope(input.aiAssistantDefaultScope),
    frontendLogsEnabled: normalizeBoolean(input.frontendLogsEnabled, DEFAULT_CONFIG.frontendLogsEnabled),
    suppressDevServerLogs: normalizeBoolean(input.suppressDevServerLogs, DEFAULT_CONFIG.suppressDevServerLogs),
  };
}
