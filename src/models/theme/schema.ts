/**
 * 主题系统类型定义
 * 统一管理所有主题相关的类型和配置
 */

// ============ 主题类型 ============

/**
 * 主题模式
 * - light: 亮色主题
 * - dark: 暗色主题
 * - tech-blue: 科技蓝主题（深蓝+霓虹效果）
 * - high-contrast: 高对比度主题（无障碍）
 * - warm-light: 暖色调主题（护眼）
 * - system: 跟随系统
 */
export const THEME_MODES = [
  "light",
  "dark",
  "tech-blue",
  "high-contrast",
  "warm-light",
  "cyber-black",
  "system",
] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

/**
 * 实际应用的主题（不包括 system）
 */
export type ResolvedTheme = Exclude<ThemeMode, "system">;

// ============ 主题颜色配置 ============

/**
 * 主题颜色变量
 * 定义每个主题的核心颜色值
 */
export interface ThemeColors {
  // 背景色
  bgPrimary: string;
  bgSecondary: string;
  bgTertiary: string;
  bgHover: string;
  bgActive: string;

  // 文本色
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textDisabled: string;

  // 强调色
  accentPrimary: string;
  accentSecondary: string;
  accentHover: string;
  accentActive: string;

  // 边框色
  borderPrimary: string;
  borderSecondary: string;
  borderFocus: string;

  // 状态色
  success: string;
  warning: string;
  error: string;
  info: string;

  // 特殊效果
  shadowColor: string;
  glowColor: string;
  overlayBg: string;
}

// ============ 主题变量配置 ============

/**
 * 完整的主题变量配置
 * 包括颜色、间距、圆角、阴影、动画等
 */
export interface ThemeVariables {
  colors: ThemeColors;

  // 间距
  spacing: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    "2xl": string;
  };

  // 圆角
  radius: {
    sm: string;
    md: string;
    lg: string;
    xl: string;
    full: string;
  };

  // 阴影
  shadow: {
    sm: string;
    md: string;
    lg: string;
    xl: string;
  };

  // 字体
  font: {
    family: string;
    size: {
      xs: string;
      sm: string;
      base: string;
      lg: string;
      xl: string;
      "2xl": string;
    };
    weight: {
      normal: string;
      medium: string;
      semibold: string;
      bold: string;
    };
  };

  // 动画
  motion: {
    duration: string;
    ease: string;
  };
}

// ============ 主题配置 ============

/**
 * 单个主题的完整配置
 */
export interface ThemeConfig {
  mode: ResolvedTheme;
  label: string;
  description: string;
  variables: ThemeVariables;
  // 是否启用特殊效果（网格、粒子、光泽等）
  enableEffects?: boolean;
}

// ============ 主题预设 ============

/**
 * 亮色主题颜色
 */
export const LIGHT_THEME_COLORS: ThemeColors = {
  bgPrimary: "#fffdfa",
  bgSecondary: "#f8f3eb",
  bgTertiary: "#efe6d9",
  bgHover: "#e7dac8",
  bgActive: "#dccbb7",

  textPrimary: "#2d2118",
  textSecondary: "#645549",
  textTertiary: "#857366",
  textDisabled: "#b6a79a",

  accentPrimary: "#c77740",
  accentSecondary: "#937053",
  accentHover: "#b36b38",
  accentActive: "#97572a",

  borderPrimary: "#eadfce",
  borderSecondary: "#d6c6b1",
  borderFocus: "#c77740",

  success: "#4f8b5d",
  warning: "#d29443",
  error: "#d35e47",
  info: "#5d8b99",

  shadowColor: "rgba(45, 33, 24, 0.12)",
  glowColor: "rgba(199, 119, 64, 0.24)",
  overlayBg: "rgba(45, 33, 24, 0.42)",
};

/**
 * 暗色主题颜色
 */
export const DARK_THEME_COLORS: ThemeColors = {
  bgPrimary: "#090b12",
  bgSecondary: "#111827",
  bgTertiary: "#1f2937",
  bgHover: "#334155",
  bgActive: "#475569",

  textPrimary: "#f8fafc",
  textSecondary: "#d1d5db",
  textTertiary: "#94a3b8",
  textDisabled: "#6b7280",

  accentPrimary: "#06b6d4",
  accentSecondary: "#ec4899",
  accentHover: "#0891b2",
  accentActive: "#0e7490",

  borderPrimary: "#374151",
  borderSecondary: "#4b5563",
  borderFocus: "#06b6d4",

  success: "#10b981",
  warning: "#f59e0b",
  error: "#ef4444",
  info: "#06b6d4",

  shadowColor: "rgba(0, 0, 0, 0.5)",
  glowColor: "rgba(148, 163, 184, 0.22)",
  overlayBg: "rgba(0, 0, 0, 0.7)",
};

/**
 * 科技蓝主题颜色
 */
export const TECH_BLUE_THEME_COLORS: ThemeColors = {
  bgPrimary: "#020617",
  bgSecondary: "#0c1222",
  bgTertiary: "#1e293b",
  bgHover: "#334155",
  bgActive: "#475569",

  textPrimary: "#f0f9ff",
  textSecondary: "#bae6fd",
  textTertiary: "#7dd3fc",
  textDisabled: "#475569",

  accentPrimary: "#0ea5e9",
  accentSecondary: "#a855f7",
  accentHover: "#0284c7",
  accentActive: "#0369a1",

  borderPrimary: "#1e3a8a",
  borderSecondary: "#1e40af",
  borderFocus: "#0ea5e9",

  success: "#10b981",
  warning: "#f59e0b",
  error: "#ef4444",
  info: "#0ea5e9",

  shadowColor: "rgba(14, 165, 233, 0.3)",
  glowColor: "rgba(14, 165, 233, 0.6)",
  overlayBg: "rgba(2, 6, 23, 0.8)",
};

/**
 * 高对比度主题颜色
 */
export const HIGH_CONTRAST_THEME_COLORS: ThemeColors = {
  bgPrimary: "#000000",
  bgSecondary: "#1a1a1a",
  bgTertiary: "#2d2d2d",
  bgHover: "#404040",
  bgActive: "#525252",

  textPrimary: "#ffffff",
  textSecondary: "#e5e5e5",
  textTertiary: "#d4d4d4",
  textDisabled: "#737373",

  accentPrimary: "#ffffff",
  accentSecondary: "#fbbf24",
  accentHover: "#f5f5f5",
  accentActive: "#e5e5e5",

  borderPrimary: "#525252",
  borderSecondary: "#737373",
  borderFocus: "#ffffff",

  success: "#22c55e",
  warning: "#fbbf24",
  error: "#f87171",
  info: "#60a5fa",

  shadowColor: "rgba(255, 255, 255, 0.2)",
  glowColor: "rgba(251, 191, 36, 0.5)",
  overlayBg: "rgba(0, 0, 0, 0.9)",
};

/**
 * 暖色调主题颜色
 */
export const WARM_LIGHT_THEME_COLORS: ThemeColors = {
  bgPrimary: "#fdf8f1",
  bgSecondary: "#f7efe3",
  bgTertiary: "#efe1ce",
  bgHover: "#e6d4bb",
  bgActive: "#dbc3a6",

  textPrimary: "#312319",
  textSecondary: "#6e5b4b",
  textTertiary: "#8b7563",
  textDisabled: "#b7a392",

  accentPrimary: "#cb7641",
  accentSecondary: "#b88a58",
  accentHover: "#b56837",
  accentActive: "#98532a",

  borderPrimary: "#e7d8c4",
  borderSecondary: "#d2bea5",
  borderFocus: "#cb7641",

  success: "#4f8b5d",
  warning: "#d0943d",
  error: "#cd6047",
  info: "#6c8fa0",

  shadowColor: "rgba(49, 35, 25, 0.12)",
  glowColor: "rgba(203, 118, 65, 0.28)",
  overlayBg: "rgba(49, 35, 25, 0.42)",
};

/**
 * 赛博黑主题颜色 - 酷炫黑色主题
 */
export const CYBER_BLACK_THEME_COLORS: ThemeColors = {
  bgPrimary: "#000000",
  bgSecondary: "#0a0a0a",
  bgTertiary: "#141414",
  bgHover: "#1f1f1f",
  bgActive: "#2a2a2a",

  textPrimary: "#00ff9f",
  textSecondary: "#00d9ff",
  textTertiary: "#a855f7",
  textDisabled: "#404040",

  accentPrimary: "#00ff9f",
  accentSecondary: "#ff00ff",
  accentHover: "#00d98a",
  accentActive: "#00b377",

  borderPrimary: "#1a1a1a",
  borderSecondary: "#2a2a2a",
  borderFocus: "#00ff9f",

  success: "#00ff9f",
  warning: "#ffaa00",
  error: "#ff0055",
  info: "#00d9ff",

  shadowColor: "rgba(0, 255, 159, 0.5)",
  glowColor: "rgba(0, 255, 159, 0.8)",
  overlayBg: "rgba(0, 0, 0, 0.95)",
};

/**
 * 默认主题变量（除颜色外的其他变量）
 */
export const DEFAULT_THEME_VARIABLES: Omit<ThemeVariables, "colors"> = {
  spacing: {
    xs: "0.25rem",
    sm: "0.5rem",
    md: "1rem",
    lg: "1.5rem",
    xl: "2rem",
    "2xl": "3rem",
  },
  radius: {
    sm: "0.25rem",
    md: "0.5rem",
    lg: "0.75rem",
    xl: "1rem",
    full: "9999px",
  },
  shadow: {
    sm: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
    md: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
    lg: "0 10px 15px -3px rgba(0, 0, 0, 0.1)",
    xl: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
  },
  font: {
    family: "system-ui, -apple-system, sans-serif",
    size: {
      xs: "0.75rem",
      sm: "0.875rem",
      base: "1rem",
      lg: "1.125rem",
      xl: "1.25rem",
      "2xl": "1.5rem",
    },
    weight: {
      normal: "400",
      medium: "500",
      semibold: "600",
      bold: "700",
    },
  },
  motion: {
    duration: "200ms",
    ease: "cubic-bezier(0.22, 1, 0.36, 1)",
  },
};

// ============ 工具函数 ============

/**
 * 获取主题配置
 */
export function getThemeConfig(mode: ResolvedTheme): ThemeConfig {
  const colorMap: Record<ResolvedTheme, ThemeColors> = {
    light: LIGHT_THEME_COLORS,
    dark: DARK_THEME_COLORS,
    "tech-blue": TECH_BLUE_THEME_COLORS,
    "high-contrast": HIGH_CONTRAST_THEME_COLORS,
    "warm-light": WARM_LIGHT_THEME_COLORS,
    "cyber-black": CYBER_BLACK_THEME_COLORS,
  };

  const labelMap: Record<ResolvedTheme, string> = {
    light: "亮色主题",
    dark: "暗色主题",
    "tech-blue": "科技蓝",
    "high-contrast": "高对比度",
    "warm-light": "暖色调",
    "cyber-black": "赛博黑",
  };

  const descriptionMap: Record<ResolvedTheme, string> = {
    light: "清新明亮，适合日常办公",
    dark: "深邃优雅，适合夜间使用",
    "tech-blue": "科技感十足，带有霓虹效果",
    "high-contrast": "高对比度，适合视力辅助",
    "warm-light": "温暖舒适，适合长时间阅读",
    "cyber-black": "赛博朋克风格，极致酷炫",
  };

  return {
    mode,
    label: labelMap[mode],
    description: descriptionMap[mode],
    variables: {
      colors: colorMap[mode],
      ...DEFAULT_THEME_VARIABLES,
    },
    enableEffects: mode === "tech-blue" || mode === "cyber-black",
  };
}

/**
 * 解析主题模式（处理 system）
 */
export function resolveThemeMode(
  mode: ThemeMode,
  systemTheme: "light" | "dark" = "light"
): ResolvedTheme {
  if (mode === "system") {
    return systemTheme;
  }
  return mode;
}

/**
 * 检查是否为暗色主题
 */
export function isDarkTheme(mode: ResolvedTheme): boolean {
  return mode === "dark" || mode === "tech-blue" || mode === "high-contrast" || mode === "cyber-black";
}

/**
 * 获取主题的 CSS 类名
 */
export function getThemeClassName(mode: ResolvedTheme): string {
  return `theme-${mode}`;
}
