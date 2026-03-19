import { DEFAULT_CONFIG, THEME_MATCHED_SHELL_BACKGROUNDS } from "./defaults";
import {
  ACCENT_TONE_PRESETS,
  AI_ASSISTANT_DEFAULT_SCOPES,
  ANIMATION_PRESETS,
  CLOUD_SYNC_CONFLICT_STRATEGIES,
  CLOUD_SYNC_INTERVALS,
  CLOUD_SYNC_PROVIDERS,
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
  type AIAssistantDefaultScope,
  type AccentTonePreset,
  type AnimationPreset,
  type CloudSyncConflictStrategy,
  type CloudSyncInterval,
  type CloudSyncProvider,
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
  type UpdateChannel,
  UPDATE_CHANNELS,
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

export function normalizeCloudSyncProvider(raw: unknown): CloudSyncProvider {
  if (typeof raw === "string" && CLOUD_SYNC_PROVIDERS.includes(raw as CloudSyncProvider)) {
    return raw as CloudSyncProvider;
  }
  return DEFAULT_CONFIG.cloudSyncProvider;
}

export function normalizeCloudSyncInterval(raw: unknown): CloudSyncInterval {
  if (typeof raw === "number" && CLOUD_SYNC_INTERVALS.includes(raw as CloudSyncInterval)) {
    return raw as CloudSyncInterval;
  }
  return DEFAULT_CONFIG.cloudSyncInterval;
}

export function normalizeCloudSyncConflictStrategy(raw: unknown): CloudSyncConflictStrategy {
  if (typeof raw === "string" && CLOUD_SYNC_CONFLICT_STRATEGIES.includes(raw as CloudSyncConflictStrategy)) {
    return raw as CloudSyncConflictStrategy;
  }
  return DEFAULT_CONFIG.cloudSyncConflictStrategy;
}

export function normalizeUpdateChannel(raw: unknown): UpdateChannel {
  if (typeof raw === "string" && UPDATE_CHANNELS.includes(raw as UpdateChannel)) {
    return raw as UpdateChannel;
  }
  return DEFAULT_CONFIG.updateChannel;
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
  return interval >= 10000 ? 10000 : 5000;
}

export function resolveEffectiveDesktopFps(config: {
  desktopFPS?: unknown;
  lowPerfMode?: unknown;
}) {
  const desktopFPS = normalizeDesktopFps(config.desktopFPS);
  if (desktopFPS === "auto") {
    return config.lowPerfMode ? 24 : 30;
  }
  if (config.lowPerfMode) {
    return Math.min(desktopFPS, 24) as Extract<DesktopFps, number>;
  }
  return desktopFPS;
}

export function resolveEffectiveDesktopQuality(config: {
  desktopQuality?: unknown;
  lowPerfMode?: unknown;
}): DesktopQuality {
  const quality = normalizeDesktopQuality(config.desktopQuality);
  if (config.lowPerfMode && quality === "high") {
    return "balanced";
  }
  return quality;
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
  const depth = normalizeDesktopColorDepth(config.desktopColorDepth);
  if (config.lowPerfMode) {
    if (depth === "medium" || depth === "low") {
      return depth;
    }
    return "medium";
  }
  if (depth === "auto") {
    return "full";
  }
  return depth;
}
