"use client";

import { useEffect, useRef } from "react";
import { useConfigStore } from "@stores/config/use-config-store";
import { setRuntimeLocale } from "@utils/runtime-locale";
import { getInstallDir } from "@services/api/system";
import {
  getAppConfigSnapshot,
  saveAppConfigSnapshot,
} from "@services/api/settings";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  DEFAULT_CONFIG,
  normalizeAccentTonePreset,
  normalizeAnimationPreset,
  getThemeMatchedShellBackground,
  normalizeShellBackgroundImage,
  normalizeShellBackgroundPreset,
  normalizeFontSize,
  normalizeGridIntensityPreset,
  normalizeHoverEffectPreset,
  normalizePersistedAppConfig,
  normalizeShadowDepthPreset,
  normalizeSurfaceOpacity,
  normalizeTerminalColorPreset,
  resolveEffectiveMonitorRefreshInterval,
  resolveEffectiveMotionEnabled,
} from "@models/config";

const ACCENT_TONES: Record<string, { primary: string; primaryRgb: string; secondary: string; secondaryRgb: string }> = {
  theme: { primary: "", primaryRgb: "", secondary: "", secondaryRgb: "" },
  blue: { primary: "#3b82f6", primaryRgb: "59, 130, 246", secondary: "#8b5cf6", secondaryRgb: "139, 92, 246" },
  violet: { primary: "#8b5cf6", primaryRgb: "139, 92, 246", secondary: "#ec4899", secondaryRgb: "236, 72, 153" },
  emerald: { primary: "#10b981", primaryRgb: "16, 185, 129", secondary: "#06b6d4", secondaryRgb: "6, 182, 212" },
  amber: { primary: "#f59e0b", primaryRgb: "245, 158, 11", secondary: "#f97316", secondaryRgb: "249, 115, 22" },
  rose: { primary: "#f43f5e", primaryRgb: "244, 63, 94", secondary: "#fb7185", secondaryRgb: "251, 113, 133" },
};

const GRID_INTENSITY: Record<string, { min: string; max: string }> = {
  off: { min: "0", max: "0" },
  subtle: { min: "0.14", max: "0.22" },
  balanced: { min: "0.3", max: "0.44" },
  strong: { min: "0.42", max: "0.6" },
};

const SHADOW_DEPTH: Record<string, string> = {
  soft: "0 10px 24px color-mix(in srgb, var(--theme-shadow-color) 16%, transparent)",
  balanced: "0 16px 36px color-mix(in srgb, var(--theme-shadow-color) 28%, transparent)",
  strong: "0 24px 56px color-mix(in srgb, var(--theme-shadow-color) 42%, transparent)",
};

export function useConfigSync() {
  const { config, updateConfig, replaceConfig } = useConfigStore();
  const configLoadedRef = useRef(false);
  const lastSavedConfigRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;

    void getAppConfigSnapshot()
      .then((response) => {
        const normalized = normalizePersistedAppConfig(ensureApiValue(response) ?? {});
        if (cancelled) return;
        replaceConfig(normalized);
        lastSavedConfigRef.current = JSON.stringify(normalized);
        configLoadedRef.current = true;
      })
      .catch(() => {
        if (cancelled) return;
        lastSavedConfigRef.current = JSON.stringify(DEFAULT_CONFIG);
        configLoadedRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, [replaceConfig]);

  useEffect(() => {
    if (!configLoadedRef.current) {
      return;
    }

    const serialized = JSON.stringify(config);
    if (serialized === lastSavedConfigRef.current) {
      return;
    }

    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      void saveAppConfigSnapshot(config)
        .then((response) => {
          const normalized = normalizePersistedAppConfig(ensureApiValue(response) ?? {});
          lastSavedConfigRef.current = JSON.stringify(normalized);
        })
        .catch(() => undefined);
      saveTimerRef.current = null;
    }, 150);

    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [config]);

  useEffect(() => {
    const font = config.fontFamily ?? DEFAULT_CONFIG.fontFamily;
    document.documentElement.setAttribute("data-app-font", font);
  }, [config.fontFamily]);

  useEffect(() => {
    const fontSize = normalizeFontSize(config.fontSize ?? DEFAULT_CONFIG.fontSize);
    document.documentElement.style.setProperty("--font-size-app", `${fontSize}px`);
  }, [config.fontSize]);

  useEffect(() => {
    const lang = config.language ?? DEFAULT_CONFIG.language;
    setRuntimeLocale(lang);
    document.documentElement.lang = lang;
  }, [config.language]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (config.defaultDownloadPath.trim()) {
      return;
    }
    if (!("__TAURI_INTERNALS__" in window)) {
      return;
    }

    let cancelled = false;
    void getInstallDir()
       .then((response) => {
        const path = ensureApiValue(response);
        if (cancelled) return;
        const normalized = path.trim();
        if (!normalized) return;
        updateConfig({ defaultDownloadPath: normalized });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [config.defaultDownloadPath, updateConfig]);

  useEffect(() => {
    const motionEnabled = resolveEffectiveMotionEnabled(config);
    document.documentElement.setAttribute("data-app-motion", motionEnabled ? "on" : "off");
  }, [config]);

  useEffect(() => {
    const animationPreset = normalizeAnimationPreset(
      config.animationPreset ?? DEFAULT_CONFIG.animationPreset
    );
    document.documentElement.setAttribute("data-app-animation", animationPreset);
  }, [config.animationPreset]);

  useEffect(() => {
    const theme = config.theme ?? DEFAULT_CONFIG.theme;
    const preset = normalizeShellBackgroundPreset(
      config.shellBackgroundPreset ?? getThemeMatchedShellBackground(theme),
    );
    const customImage = normalizeShellBackgroundImage(config.shellBackgroundImage);
    const effectivePreset =
      preset === "custom" && !customImage
        ? getThemeMatchedShellBackground(theme)
        : preset;

    document.documentElement.setAttribute("data-app-shell-bg", effectivePreset);

    if (effectivePreset === "custom" && customImage) {
      document.documentElement.style.setProperty(
        "--app-shell-custom-bg",
        `url("${customImage}")`,
      );
      return;
    }

    document.documentElement.style.removeProperty("--app-shell-custom-bg");
  }, [config.theme, config.shellBackgroundImage, config.shellBackgroundPreset]);

  useEffect(() => {
    const colorPreset = normalizeTerminalColorPreset(
      config.terminalColorPreset ?? DEFAULT_CONFIG.terminalColorPreset
    );
    document.documentElement.setAttribute("data-app-terminal-color", colorPreset);
  }, [config.terminalColorPreset]);

  useEffect(() => {
    const hoverPreset = normalizeHoverEffectPreset(
      config.hoverEffectPreset ?? DEFAULT_CONFIG.hoverEffectPreset
    );
    document.documentElement.setAttribute("data-app-hover-effect", hoverPreset);
  }, [config.hoverEffectPreset]);

  useEffect(() => {
    const lowPerfMode = config.lowPerfMode === true;
    document.documentElement.setAttribute("data-app-low-perf", lowPerfMode ? "on" : "off");
  }, [config.lowPerfMode]);

  useEffect(() => {
    const monitorRefreshInterval = resolveEffectiveMonitorRefreshInterval(
      config.monitorRefreshInterval ?? DEFAULT_CONFIG.monitorRefreshInterval,
      config.lowPerfMode,
    );
    document.documentElement.style.setProperty("--app-monitor-refresh-interval-ms", String(monitorRefreshInterval));
  }, [config.lowPerfMode, config.monitorRefreshInterval]);

  useEffect(() => {
    const accentTone = normalizeAccentTonePreset(config.accentTonePreset ?? DEFAULT_CONFIG.accentTonePreset);
    const tone = ACCENT_TONES[accentTone] ?? ACCENT_TONES.theme;
    if (accentTone === "theme") {
      document.documentElement.style.removeProperty("--theme-accent-primary");
      document.documentElement.style.removeProperty("--theme-accent-primary-rgb");
      document.documentElement.style.removeProperty("--theme-accent-secondary");
      document.documentElement.style.removeProperty("--theme-accent-secondary-rgb");
      return;
    }
    document.documentElement.style.setProperty("--theme-accent-primary", tone.primary);
    document.documentElement.style.setProperty("--theme-accent-primary-rgb", tone.primaryRgb);
    document.documentElement.style.setProperty("--theme-accent-secondary", tone.secondary);
    document.documentElement.style.setProperty("--theme-accent-secondary-rgb", tone.secondaryRgb);
  }, [config.accentTonePreset]);

  useEffect(() => {
    const surfaceOpacity = normalizeSurfaceOpacity(config.surfaceOpacity ?? DEFAULT_CONFIG.surfaceOpacity);
    document.documentElement.style.setProperty("--app-surface-opacity", `${surfaceOpacity / 100}`);
    document.documentElement.style.setProperty(
      "--app-panel-bg",
      `color-mix(in srgb, var(--theme-bg-secondary) ${surfaceOpacity}%, transparent)`
    );
  }, [config.surfaceOpacity]);

  useEffect(() => {
    const shadowDepth = normalizeShadowDepthPreset(config.shadowDepthPreset ?? DEFAULT_CONFIG.shadowDepthPreset);
    document.documentElement.style.setProperty("--app-panel-shadow", SHADOW_DEPTH[shadowDepth] ?? SHADOW_DEPTH.balanced);
  }, [config.shadowDepthPreset]);

  useEffect(() => {
    const gridIntensity = normalizeGridIntensityPreset(config.gridIntensityPreset ?? DEFAULT_CONFIG.gridIntensityPreset);
    const grid = GRID_INTENSITY[gridIntensity] ?? GRID_INTENSITY.balanced;
    document.documentElement.style.setProperty("--app-grid-opacity-min", grid.min);
    document.documentElement.style.setProperty("--app-grid-opacity-max", grid.max);
  }, [config.gridIntensityPreset]);

  return config;
}
