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

export const TERMINAL_HOTKEY_PRESETS = ["default", "vscode", "iterm"] as const;
export type TerminalHotkeyPreset = (typeof TERMINAL_HOTKEY_PRESETS)[number];

export const TERMINAL_COLOR_PRESETS = ["cyan", "emerald", "amber"] as const;
export type TerminalColorPreset = (typeof TERMINAL_COLOR_PRESETS)[number];

export const MONITOR_REFRESH_INTERVALS = [1000, 2000, 5000, 10000] as const;
export type MonitorRefreshInterval = (typeof MONITOR_REFRESH_INTERVALS)[number];

export const DESKTOP_FPS_OPTIONS = ["auto", 15, 24, 30, 45, 60] as const;
export type DesktopFps = (typeof DESKTOP_FPS_OPTIONS)[number];

export const DESKTOP_QUALITY_OPTIONS = ["low", "balanced", "high"] as const;
export type DesktopQuality = (typeof DESKTOP_QUALITY_OPTIONS)[number];

export const DESKTOP_COLOR_DEPTH_OPTIONS = ["auto", "low", "medium", "high", "full"] as const;
export type DesktopColorDepth = (typeof DESKTOP_COLOR_DEPTH_OPTIONS)[number];

export const CLOUD_SYNC_PROVIDERS = ["icloud", "github", "webdav"] as const;
export type CloudSyncProvider = (typeof CLOUD_SYNC_PROVIDERS)[number];

export const CLOUD_SYNC_INTERVALS = [15, 30, 60] as const;
export type CloudSyncInterval = (typeof CLOUD_SYNC_INTERVALS)[number];

export const CLOUD_SYNC_CONFLICT_STRATEGIES = ["manual", "local-first", "remote-first"] as const;
export type CloudSyncConflictStrategy = (typeof CLOUD_SYNC_CONFLICT_STRATEGIES)[number];

export const UPDATE_CHANNELS = ["stable", "beta"] as const;
export type UpdateChannel = (typeof UPDATE_CHANNELS)[number];

export const HOVER_EFFECT_PRESETS = ["none", "lift", "glow", "tilt"] as const;
export type HoverEffectPreset = (typeof HOVER_EFFECT_PRESETS)[number];

export const ACCENT_TONE_PRESETS = ["theme", "blue", "violet", "emerald", "amber", "rose"] as const;
export type AccentTonePreset = (typeof ACCENT_TONE_PRESETS)[number];

export const SHADOW_DEPTH_PRESETS = ["soft", "balanced", "strong"] as const;
export type ShadowDepthPreset = (typeof SHADOW_DEPTH_PRESETS)[number];

export const GRID_INTENSITY_PRESETS = ["off", "subtle", "balanced", "strong"] as const;
export type GridIntensityPreset = (typeof GRID_INTENSITY_PRESETS)[number];

export const AI_ASSISTANT_DEFAULT_SCOPES = ["current-page", "workspace", "global"] as const;
export type AIAssistantDefaultScope = (typeof AI_ASSISTANT_DEFAULT_SCOPES)[number];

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
  terminalHotkeyPreset: TerminalHotkeyPreset;
  terminalHotkeyNewTab: string;
  terminalHotkeySplit: string;
  terminalHotkeyClear: string;
  terminalColorPreset: TerminalColorPreset;
  defaultDownloadPath: string;
  lowPerfMode: boolean;
  monitorRefreshInterval: MonitorRefreshInterval;
  monitorShowNetworkChart: boolean;
  monitorShowProcessList: boolean;
  desktopFPS: DesktopFps;
  desktopQuality: DesktopQuality;
  desktopColorDepth: DesktopColorDepth;
  vncAppPreferences: Record<string, string | number | boolean>;
  cloudSyncEnabled: boolean;
  cloudSyncProvider: CloudSyncProvider;
  cloudSyncAutoSync: boolean;
  cloudSyncEncrypt: boolean;
  cloudSyncInterval: CloudSyncInterval;
  cloudSyncConflictStrategy: CloudSyncConflictStrategy;
  updateChannel: UpdateChannel;
  updateAutoCheck: boolean;
  updateAutoDownload: boolean;
  aiAssistantEnabled: boolean;
  aiAssistantModel: string;
  aiAssistantAgent: string;
  aiAssistantSkills: string[];
  aiAssistantDefaultScope: AIAssistantDefaultScope;
  frontendLogsEnabled: boolean;
  suppressDevServerLogs: boolean;
}
