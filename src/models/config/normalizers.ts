import { DEFAULT_CONFIG, THEME_MATCHED_SHELL_BACKGROUNDS } from "./defaults";
import {
  ACCENT_TONE_PRESETS,
  ANIMATION_PRESETS,
  GRID_INTENSITY_PRESETS,
  HOVER_EFFECT_PRESETS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  MONITOR_REFRESH_INTERVALS,
  SHADOW_DEPTH_PRESETS,
  SHELL_BACKGROUND_PRESETS,
  TERMINAL_BACKGROUND_MODES,
  TERMINAL_BACKGROUND_PRESETS,
  type AccentTonePreset,
  type AnimationPreset,
  type GridIntensityPreset,
  type HoverEffectPreset,
  type MonitorRefreshInterval,
  type ShadowDepthPreset,
  type ShellBackgroundPreset,
  type TerminalBackgroundMode,
  type TerminalBackgroundPreset,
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

export function normalizeTerminalForegroundColor(raw: unknown): string {
  if (typeof raw !== "string") {
    return DEFAULT_CONFIG.terminalForegroundColor;
  }
  const normalized = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
    return normalized.toLowerCase();
  }
  return DEFAULT_CONFIG.terminalForegroundColor;
}

export function normalizeTerminalBackgroundMode(raw: unknown): TerminalBackgroundMode {
  if (
    typeof raw === "string" &&
    TERMINAL_BACKGROUND_MODES.includes(raw as TerminalBackgroundMode)
  ) {
    return raw as TerminalBackgroundMode;
  }
  return DEFAULT_CONFIG.terminalBackgroundMode;
}

export function normalizeTerminalBackgroundPreset(raw: unknown): TerminalBackgroundPreset {
  if (
    typeof raw === "string" &&
    TERMINAL_BACKGROUND_PRESETS.includes(raw as TerminalBackgroundPreset)
  ) {
    return raw as TerminalBackgroundPreset;
  }
  return DEFAULT_CONFIG.terminalBackgroundPreset;
}

export function normalizeTerminalBackgroundImagePath(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return DEFAULT_CONFIG.terminalBackgroundImagePath;
  }
  const normalized = raw.trim();
  if (!normalized) {
    return null;
  }
  return normalized;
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
