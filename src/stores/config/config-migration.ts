import type { AppConfig, ThemePreset } from "@models/config/schema";
import {
  normalizeAccentTonePreset,
  normalizeAIAssistantDefaultScope,
  normalizeAIAssistantSkills,
  normalizeAnimationPreset,
  normalizeCloudSyncConflictStrategy,
  normalizeCloudSyncInterval,
  normalizeCloudSyncProvider,
  normalizeDesktopColorDepth,
  normalizeDesktopFps,
  normalizeDesktopQuality,
  normalizeFontSize,
  getThemeMatchedShellBackground,
  normalizeGridIntensityPreset,
  normalizeHoverEffectPreset,
  normalizeMonitorRefreshInterval,
  normalizeShadowDepthPreset,
  normalizeShellBackgroundImage,
  normalizeSurfaceOpacity,
  normalizeTerminalColorPreset,
  normalizeTerminalFontSize,
  normalizeTerminalHotkeyPreset,
  normalizeTerminalMouseWheelSpeed,
  normalizeUpdateChannel,
} from "@models/config/normalizers";
import { DEFAULT_CONFIG } from "@models/config/defaults";
import { THEME_PRESETS } from "@models/config/schema";

type PersistedConfigState = {
  config?: Partial<AppConfig>;
};

const REMOVED_CONFIG_KEYS = new Set([
  "showGrid",
  "pageAnimation",
  "pageAnimationIntensity",
  "pageTransitionPreset",
  "pointerEffectEnabled",
  "clickEffectEnabled",
]);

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

export function migrateConfigState(persistedState: unknown, persistedVersion: number) {
  if (!persistedState || typeof persistedState !== "object") {
    return { config: DEFAULT_CONFIG };
  }

  const state = persistedState as PersistedConfigState;
  const restConfig = Object.fromEntries(
    Object.entries(state.config ?? {}).filter(([key]) => !REMOVED_CONFIG_KEYS.has(key)),
  ) as Partial<AppConfig>;
  const rawTheme = state.config?.theme;
  const nextTheme = THEME_PRESETS.includes(rawTheme as ThemePreset)
    ? (rawTheme as ThemePreset)
    : DEFAULT_CONFIG.theme;
  const rawLanguage = state.config?.language;
  const nextLanguage =
    rawLanguage === "zh-CN" || rawLanguage === "zh-TW" || rawLanguage === "en-US" ? rawLanguage : DEFAULT_CONFIG.language;
  const rawFontFamily = state.config?.fontFamily;
  const nextFontFamily =
    rawFontFamily === "system" ||
    rawFontFamily === "mono" ||
    rawFontFamily === "serif" ||
    rawFontFamily === "rounded"
      ? rawFontFamily
      : DEFAULT_CONFIG.fontFamily;
  const rawTerminalFontFamily = state.config?.terminalFontFamily;
  const nextTerminalFontFamily =
    rawTerminalFontFamily === "system" ||
    rawTerminalFontFamily === "mono" ||
    rawTerminalFontFamily === "serif" ||
    rawTerminalFontFamily === "rounded"
      ? rawTerminalFontFamily
      : DEFAULT_CONFIG.terminalFontFamily;
  const nextAnimationPreset = normalizeAnimationPreset(state.config?.animationPreset);
  const nextMotionEnabled =
    typeof state.config?.motionEnabled === "boolean"
      ? persistedVersion < 17 &&
        !state.config.motionEnabled &&
        nextAnimationPreset !== "none"
        ? true
        : state.config.motionEnabled
      : DEFAULT_CONFIG.motionEnabled;
  const nextShellBackgroundPreset = getThemeMatchedShellBackground(nextTheme);
  const nextShellBackgroundImage = normalizeShellBackgroundImage(state.config?.shellBackgroundImage);
  const nextTerminalMouseWheelSpeed = normalizeTerminalMouseWheelSpeed(state.config?.terminalMouseWheelSpeed);
  const nextTerminalHotkeyPreset = normalizeTerminalHotkeyPreset(state.config?.terminalHotkeyPreset);
  const nextTerminalColorPreset = normalizeTerminalColorPreset(state.config?.terminalColorPreset);
  const nextTerminalCopyOnSelect =
    typeof state.config?.terminalCopyOnSelect === "boolean"
      ? state.config.terminalCopyOnSelect
      : DEFAULT_CONFIG.terminalCopyOnSelect;
  const nextTerminalRightClickPaste =
    typeof state.config?.terminalRightClickPaste === "boolean"
      ? state.config.terminalRightClickPaste
      : DEFAULT_CONFIG.terminalRightClickPaste;
  const nextTerminalHotkeyNewTab =
    typeof state.config?.terminalHotkeyNewTab === "string" && state.config.terminalHotkeyNewTab.trim()
      ? state.config.terminalHotkeyNewTab.trim()
      : DEFAULT_CONFIG.terminalHotkeyNewTab;
  const nextTerminalHotkeySplit =
    typeof state.config?.terminalHotkeySplit === "string" && state.config.terminalHotkeySplit.trim()
      ? state.config.terminalHotkeySplit.trim()
      : DEFAULT_CONFIG.terminalHotkeySplit;
  const nextTerminalHotkeyClear =
    typeof state.config?.terminalHotkeyClear === "string" && state.config.terminalHotkeyClear.trim()
      ? state.config.terminalHotkeyClear.trim()
      : DEFAULT_CONFIG.terminalHotkeyClear;
  const nextDefaultDownloadPath =
    typeof state.config?.defaultDownloadPath === "string"
      ? state.config.defaultDownloadPath.trim()
      : DEFAULT_CONFIG.defaultDownloadPath;
  const nextMonitorRefreshInterval = normalizeMonitorRefreshInterval(state.config?.monitorRefreshInterval);
  const nextMonitorShowNetworkChart =
    typeof state.config?.monitorShowNetworkChart === "boolean"
      ? state.config.monitorShowNetworkChart
      : DEFAULT_CONFIG.monitorShowNetworkChart;
  const nextMonitorShowProcessList =
    persistedVersion < 19
      ? false
      : typeof state.config?.monitorShowProcessList === "boolean"
      ? state.config.monitorShowProcessList
      : DEFAULT_CONFIG.monitorShowProcessList;
  const nextLowPerfMode =
    typeof state.config?.lowPerfMode === "boolean"
      ? state.config.lowPerfMode
      : DEFAULT_CONFIG.lowPerfMode;
  const nextDesktopFPS = normalizeDesktopFps(state.config?.desktopFPS);
  const nextDesktopQuality = normalizeDesktopQuality(state.config?.desktopQuality);
  const nextDesktopColorDepth = normalizeDesktopColorDepth(state.config?.desktopColorDepth);
  const nextVncAppPreferences = normalizeVncAppPreferences(state.config?.vncAppPreferences);
  const nextCloudSyncEnabled =
    typeof state.config?.cloudSyncEnabled === "boolean"
      ? state.config.cloudSyncEnabled
      : DEFAULT_CONFIG.cloudSyncEnabled;
  const nextCloudSyncProvider = normalizeCloudSyncProvider(state.config?.cloudSyncProvider);
  const nextCloudSyncAutoSync =
    typeof state.config?.cloudSyncAutoSync === "boolean"
      ? state.config.cloudSyncAutoSync
      : DEFAULT_CONFIG.cloudSyncAutoSync;
  const nextCloudSyncEncrypt =
    typeof state.config?.cloudSyncEncrypt === "boolean"
      ? state.config.cloudSyncEncrypt
      : DEFAULT_CONFIG.cloudSyncEncrypt;
  const nextCloudSyncInterval = normalizeCloudSyncInterval(state.config?.cloudSyncInterval);
  const nextCloudSyncConflictStrategy = normalizeCloudSyncConflictStrategy(state.config?.cloudSyncConflictStrategy);
  const nextUpdateChannel = normalizeUpdateChannel(state.config?.updateChannel);
  const nextUpdateAutoCheck =
    typeof state.config?.updateAutoCheck === "boolean"
      ? state.config.updateAutoCheck
      : DEFAULT_CONFIG.updateAutoCheck;
  const nextUpdateAutoDownload =
    typeof state.config?.updateAutoDownload === "boolean"
      ? state.config.updateAutoDownload
      : DEFAULT_CONFIG.updateAutoDownload;
  const nextAiAssistantEnabled =
    typeof state.config?.aiAssistantEnabled === "boolean"
      ? state.config.aiAssistantEnabled
      : DEFAULT_CONFIG.aiAssistantEnabled;
  const nextAiAssistantModel =
    typeof state.config?.aiAssistantModel === "string" && state.config.aiAssistantModel.trim()
      ? state.config.aiAssistantModel.trim()
      : DEFAULT_CONFIG.aiAssistantModel;
  const nextAiAssistantAgent =
    typeof state.config?.aiAssistantAgent === "string" && state.config.aiAssistantAgent.trim()
      ? state.config.aiAssistantAgent.trim()
      : DEFAULT_CONFIG.aiAssistantAgent;
  const nextAiAssistantSkills = normalizeAIAssistantSkills(state.config?.aiAssistantSkills);
  const nextAiAssistantDefaultScope = normalizeAIAssistantDefaultScope(state.config?.aiAssistantDefaultScope);
  const nextFrontendLogsEnabled =
    typeof state.config?.frontendLogsEnabled === "boolean"
      ? state.config.frontendLogsEnabled
      : DEFAULT_CONFIG.frontendLogsEnabled;
  const nextSuppressDevServerLogs =
    typeof state.config?.suppressDevServerLogs === "boolean"
      ? state.config.suppressDevServerLogs
      : DEFAULT_CONFIG.suppressDevServerLogs;
  const nextHoverEffectPreset = normalizeHoverEffectPreset(state.config?.hoverEffectPreset);
  const nextAccentTonePreset = normalizeAccentTonePreset(state.config?.accentTonePreset);
  const nextSurfaceOpacity = normalizeSurfaceOpacity(state.config?.surfaceOpacity);
  const nextShadowDepthPreset = normalizeShadowDepthPreset(state.config?.shadowDepthPreset);
  const nextGridIntensityPreset = normalizeGridIntensityPreset(state.config?.gridIntensityPreset);

  return {
    ...state,
    config: {
      ...DEFAULT_CONFIG,
      ...restConfig,
      theme: nextTheme,
      language: nextLanguage,
      fontFamily: nextFontFamily,
      fontSize: normalizeFontSize(state.config?.fontSize),
      terminalFontFamily: nextTerminalFontFamily,
      terminalFontSize: normalizeTerminalFontSize(state.config?.terminalFontSize),
      motionEnabled: nextMotionEnabled,
      animationPreset: nextAnimationPreset,
      hoverEffectPreset: nextHoverEffectPreset,
      accentTonePreset: nextAccentTonePreset,
      surfaceOpacity: nextSurfaceOpacity,
      shadowDepthPreset: nextShadowDepthPreset,
      gridIntensityPreset: nextGridIntensityPreset,
      shellBackgroundPreset: nextShellBackgroundPreset,
      shellBackgroundImage: nextShellBackgroundImage,
      terminalMouseWheelSpeed: nextTerminalMouseWheelSpeed,
      terminalCopyOnSelect: nextTerminalCopyOnSelect,
      terminalRightClickPaste: nextTerminalRightClickPaste,
      terminalHotkeyPreset: nextTerminalHotkeyPreset,
      terminalHotkeyNewTab: nextTerminalHotkeyNewTab,
      terminalHotkeySplit: nextTerminalHotkeySplit,
      terminalHotkeyClear: nextTerminalHotkeyClear,
      terminalColorPreset: nextTerminalColorPreset,
      defaultDownloadPath: nextDefaultDownloadPath,
      lowPerfMode: nextLowPerfMode,
      monitorRefreshInterval: nextMonitorRefreshInterval,
      monitorShowNetworkChart: nextMonitorShowNetworkChart,
      monitorShowProcessList: nextMonitorShowProcessList,
      desktopFPS: nextDesktopFPS,
      desktopQuality: nextDesktopQuality,
      desktopColorDepth: nextDesktopColorDepth,
      vncAppPreferences: nextVncAppPreferences,
      cloudSyncEnabled: nextCloudSyncEnabled,
      cloudSyncProvider: nextCloudSyncProvider,
      cloudSyncAutoSync: nextCloudSyncAutoSync,
      cloudSyncEncrypt: nextCloudSyncEncrypt,
      cloudSyncInterval: nextCloudSyncInterval,
      cloudSyncConflictStrategy: nextCloudSyncConflictStrategy,
      updateChannel: nextUpdateChannel,
      updateAutoCheck: nextUpdateAutoCheck,
      updateAutoDownload: nextUpdateAutoDownload,
      aiAssistantEnabled: nextAiAssistantEnabled,
      aiAssistantModel: nextAiAssistantModel,
      aiAssistantAgent: nextAiAssistantAgent,
      aiAssistantSkills: nextAiAssistantSkills,
      aiAssistantDefaultScope: nextAiAssistantDefaultScope,
      frontendLogsEnabled: nextFrontendLogsEnabled,
      suppressDevServerLogs: nextSuppressDevServerLogs,
    },
  };
}
