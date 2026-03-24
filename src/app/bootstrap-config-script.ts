import { DEFAULT_CONFIG, THEME_MATCHED_SHELL_BACKGROUNDS } from "@models/config/defaults";
import {
  CYBER_BLACK_THEME_COLORS,
  DARK_THEME_COLORS,
  HIGH_CONTRAST_THEME_COLORS,
  LIGHT_THEME_COLORS,
  TECH_BLUE_THEME_COLORS,
  WARM_LIGHT_THEME_COLORS,
  type ThemeColors,
} from "@models/theme/schema";

const STORAGE_KEY = "mshellx-config";

const DARK_THEMES = ["dark", "tech-blue", "high-contrast", "cyber-black"] as const;

const ACCENT_TONES = {
  theme: null,
  blue: {
    primary: "#3b82f6",
    primaryRgb: "59, 130, 246",
    secondary: "#8b5cf6",
    secondaryRgb: "139, 92, 246",
  },
  violet: {
    primary: "#8b5cf6",
    primaryRgb: "139, 92, 246",
    secondary: "#ec4899",
    secondaryRgb: "236, 72, 153",
  },
  emerald: {
    primary: "#10b981",
    primaryRgb: "16, 185, 129",
    secondary: "#06b6d4",
    secondaryRgb: "6, 182, 212",
  },
  amber: {
    primary: "#f59e0b",
    primaryRgb: "245, 158, 11",
    secondary: "#f97316",
    secondaryRgb: "249, 115, 22",
  },
  rose: {
    primary: "#f43f5e",
    primaryRgb: "244, 63, 94",
    secondary: "#fb7185",
    secondaryRgb: "251, 113, 133",
  },
} as const;

const GRID_INTENSITY = {
  off: { min: "0", max: "0" },
  subtle: { min: "0.14", max: "0.22" },
  balanced: { min: "0.3", max: "0.44" },
  strong: { min: "0.42", max: "0.6" },
} as const;

const SHADOW_DEPTH = {
  soft: "0 10px 24px color-mix(in srgb, var(--theme-shadow-color) 16%, transparent)",
  balanced:
    "0 16px 36px color-mix(in srgb, var(--theme-shadow-color) 28%, transparent)",
  strong:
    "0 24px 56px color-mix(in srgb, var(--theme-shadow-color) 42%, transparent)",
} as const;

function hexToRgb(hex: string) {
  const normalized = hex.replace(/^#/, "");
  const value =
    normalized.length === 3
      ? normalized
          .split("")
          .map((part) => `${part}${part}`)
          .join("")
      : normalized;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function createThemeStyleVars(colors: ThemeColors) {
  return {
    "--theme-bg-primary": colors.bgPrimary,
    "--theme-bg-secondary": colors.bgSecondary,
    "--theme-bg-tertiary": colors.bgTertiary,
    "--theme-bg-hover": colors.bgHover,
    "--theme-bg-active": colors.bgActive,
    "--theme-text-primary": colors.textPrimary,
    "--theme-text-secondary": colors.textSecondary,
    "--theme-text-tertiary": colors.textTertiary,
    "--theme-text-disabled": colors.textDisabled,
    "--theme-accent-primary": colors.accentPrimary,
    "--theme-accent-secondary": colors.accentSecondary,
    "--theme-accent-primary-rgb": hexToRgb(colors.accentPrimary),
    "--theme-accent-secondary-rgb": hexToRgb(colors.accentSecondary),
    "--theme-accent-hover": colors.accentHover,
    "--theme-accent-active": colors.accentActive,
    "--theme-border-primary": colors.borderPrimary,
    "--theme-border-secondary": colors.borderSecondary,
    "--theme-border-focus": colors.borderFocus,
    "--theme-success": colors.success,
    "--theme-warning": colors.warning,
    "--theme-error": colors.error,
    "--theme-info": colors.info,
    "--theme-shadow-color": colors.shadowColor,
    "--theme-glow-color": colors.glowColor,
    "--theme-overlay-bg": colors.overlayBg,
    "--app-page-bg": `linear-gradient(180deg, ${colors.bgPrimary} 0%, ${colors.bgSecondary} 100%)`,
    "--app-panel-bg": `color-mix(in srgb, ${colors.bgSecondary} 82%, transparent)`,
    "--app-panel-border": `color-mix(in srgb, ${colors.borderPrimary} 72%, transparent)`,
    "--app-panel-shadow": `0 16px 36px ${colors.shadowColor}`,
    "--app-grid-line": `color-mix(in srgb, ${colors.borderSecondary} 26%, transparent)`,
  };
}

const THEME_STYLE_VARS = {
  light: createThemeStyleVars(LIGHT_THEME_COLORS),
  dark: createThemeStyleVars(DARK_THEME_COLORS),
  "tech-blue": createThemeStyleVars(TECH_BLUE_THEME_COLORS),
  "high-contrast": createThemeStyleVars(HIGH_CONTRAST_THEME_COLORS),
  "warm-light": createThemeStyleVars(WARM_LIGHT_THEME_COLORS),
  "cyber-black": createThemeStyleVars(CYBER_BLACK_THEME_COLORS),
} as const;

export function getConfigBootstrapScript() {
  return `(() => {
    const storageKey = ${JSON.stringify(STORAGE_KEY)};
    const defaultConfig = ${JSON.stringify(DEFAULT_CONFIG)};
    const themeStyleVars = ${JSON.stringify(THEME_STYLE_VARS)};
    const accentTones = ${JSON.stringify(ACCENT_TONES)};
    const gridIntensity = ${JSON.stringify(GRID_INTENSITY)};
    const shadowDepth = ${JSON.stringify(SHADOW_DEPTH)};
    const themeBackgrounds = ${JSON.stringify(THEME_MATCHED_SHELL_BACKGROUNDS)};
    const darkThemes = ${JSON.stringify(DARK_THEMES)};
    const root = document.documentElement;

    const clamp = (value, min, max, fallback) => {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return fallback;
      }
      return Math.max(min, Math.min(max, Math.round(value)));
    };

    const readBootConfig = () => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) {
          return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") {
          return null;
        }
        const candidate =
          parsed.state && typeof parsed.state === "object" && parsed.state.config
            ? parsed.state.config
            : parsed.config;
        return candidate && typeof candidate === "object" ? candidate : null;
      } catch {
        return null;
      }
    };

    const candidate = readBootConfig();
    const merged =
      candidate && typeof candidate === "object"
        ? { ...defaultConfig, ...candidate }
        : { ...defaultConfig };

    const theme = themeStyleVars[merged.theme] ? merged.theme : defaultConfig.theme;
    const language = ["zh-CN", "zh-TW", "en-US"].includes(merged.language)
      ? merged.language
      : defaultConfig.language;
    const fontSize = clamp(merged.fontSize, 12, 24, defaultConfig.fontSize);
    const surfaceOpacity = clamp(
      merged.surfaceOpacity,
      40,
      96,
      defaultConfig.surfaceOpacity,
    );

    const resolvedConfig = {
      ...merged,
      theme,
      language,
      fontSize,
      surfaceOpacity,
    };

    window.__MSHELLX_BOOT_CONFIG__ = resolvedConfig;

    root.lang = language;
    root.setAttribute("data-theme", theme);
    root.setAttribute(
      "data-app-theme",
      darkThemes.includes(theme) ? "dark" : "light",
    );

    const themeClassName = "theme-" + theme;
    root.className = root.className
      .split(/\\s+/)
      .filter(Boolean)
      .filter((item) => !item.startsWith("theme-"))
      .concat(themeClassName)
      .join(" ");

    Object.entries(themeStyleVars[theme]).forEach(([name, value]) => {
      root.style.setProperty(name, value);
    });

    root.setAttribute(
      "data-app-font",
      resolvedConfig.fontFamily || defaultConfig.fontFamily,
    );
    root.style.setProperty("--font-size-app", fontSize + "px");
    root.setAttribute(
      "data-app-motion",
      resolvedConfig.motionEnabled && !resolvedConfig.lowPerfMode ? "on" : "off",
    );
    root.setAttribute(
      "data-app-animation",
      typeof resolvedConfig.animationPreset === "string"
        ? resolvedConfig.animationPreset
        : defaultConfig.animationPreset,
    );
    root.setAttribute(
      "data-app-hover-effect",
      typeof resolvedConfig.hoverEffectPreset === "string"
        ? resolvedConfig.hoverEffectPreset
        : defaultConfig.hoverEffectPreset,
    );
    root.setAttribute(
      "data-app-terminal-color",
      typeof resolvedConfig.terminalColorPreset === "string"
        ? resolvedConfig.terminalColorPreset
        : defaultConfig.terminalColorPreset,
    );
    root.setAttribute("data-app-low-perf", resolvedConfig.lowPerfMode ? "on" : "off");
    root.setAttribute(
      "data-app-shell-bg",
      themeBackgrounds[theme] || themeBackgrounds[defaultConfig.theme],
    );

    const accentTone = accentTones[resolvedConfig.accentTonePreset];
    if (accentTone) {
      root.style.setProperty("--theme-accent-primary", accentTone.primary);
      root.style.setProperty("--theme-accent-primary-rgb", accentTone.primaryRgb);
      root.style.setProperty("--theme-accent-secondary", accentTone.secondary);
      root.style.setProperty("--theme-accent-secondary-rgb", accentTone.secondaryRgb);
    } else {
      root.style.removeProperty("--theme-accent-primary");
      root.style.removeProperty("--theme-accent-primary-rgb");
      root.style.removeProperty("--theme-accent-secondary");
      root.style.removeProperty("--theme-accent-secondary-rgb");
    }

    root.style.setProperty("--app-surface-opacity", String(surfaceOpacity / 100));
    root.style.setProperty(
      "--app-panel-bg",
      "color-mix(in srgb, var(--theme-bg-secondary) " + surfaceOpacity + "%, transparent)",
    );

    const shadow =
      shadowDepth[resolvedConfig.shadowDepthPreset] ||
      shadowDepth[defaultConfig.shadowDepthPreset];
    root.style.setProperty("--app-panel-shadow", shadow);

    const grid =
      gridIntensity[resolvedConfig.gridIntensityPreset] ||
      gridIntensity[defaultConfig.gridIntensityPreset];
    root.style.setProperty("--app-grid-opacity-min", grid.min);
    root.style.setProperty("--app-grid-opacity-max", grid.max);
  })();`;
}
