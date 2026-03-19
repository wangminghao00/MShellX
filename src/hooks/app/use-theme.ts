import { useEffect, useMemo, useState } from "react";
import { useConfigStore } from "@stores/config/use-config-store";
import type { ThemePreset } from "@models/config";
import {
  type ThemeMode,
  type ResolvedTheme,
  getThemeConfig,
  isDarkTheme,
  getThemeClassName,
  resolveThemeMode,
} from "@models/theme/schema";

/**
 * 主题 Hook 返回值
 */
export interface UseThemeReturn {
  /** 当前主题模式 */
  theme: ThemePreset;
  /** 解析后的实际主题 */
  resolvedTheme: ResolvedTheme;
  /** 主题配置 */
  themeConfig: ReturnType<typeof getThemeConfig>;
  /** 是否为暗色主题 */
  isDark: boolean;
  /** 主题 CSS 类名 */
  themeClassName: string;
  /** 切换主题 */
  setTheme: (theme: ThemePreset) => void;
  /** 系统主题 */
  systemTheme: "light" | "dark";
}

/**
 * 获取系统主题偏好
 */
function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * 将 hex 颜色转换为 RGB 值
 */
function hexToRgb(hex: string): string {
  // 移除 # 号
  hex = hex.replace(/^#/, "");

  // 处理 3 位 hex
  if (hex.length === 3) {
    hex = hex.split("").map(c => c + c).join("");
  }

  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);

  return `${r}, ${g}, ${b}`;
}

/**
 * 主题管理 Hook
 *
 * 功能：
 * - 统一管理主题状态
 * - 兼容 legacy system 主题
 * - 监听系统主题变化
 * - 应用主题到 DOM
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { theme, resolvedTheme, isDark, setTheme } = useTheme();
 *
 *   return (
 *     <div>
 *       <p>当前主题: {resolvedTheme}</p>
 *       <button onClick={() => setTheme('dark')}>切换到暗色</button>
 *     </div>
 *   );
 * }
 * ```
 */
export function useTheme(): UseThemeReturn {
  const { config, updateConfig } = useConfigStore();
  const theme = config.theme;

  const [systemTheme, setSystemTheme] = useState<"light" | "dark">(() => getSystemTheme());

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      setSystemTheme(mediaQuery.matches ? "dark" : "light");
    };

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const resolvedTheme = useMemo(
    () => resolveThemeMode(theme as ThemeMode, systemTheme),
    [theme, systemTheme]
  );

  // 获取主题配置
  const themeConfig = useMemo(
    () => getThemeConfig(resolvedTheme),
    [resolvedTheme]
  );

  // 判断是否为暗色主题
  const isDark = useMemo(() => isDarkTheme(resolvedTheme), [resolvedTheme]);

  // 获取主题类名
  const themeClassName = useMemo(
    () => getThemeClassName(resolvedTheme),
    [resolvedTheme]
  );

  // 应用主题到 DOM
  useEffect(() => {
    if (typeof document === "undefined") return;

    const root = document.documentElement;

    // 设置主题属性
    root.setAttribute("data-theme", resolvedTheme);
    root.setAttribute("data-app-theme", isDark ? "dark" : "light");

    // 设置主题类名
    root.className = root.className
      .split(" ")
      .filter((cls) => !cls.startsWith("theme-"))
      .concat(themeClassName)
      .join(" ");

    // 应用 CSS 变量
    const { colors, spacing, radius, shadow, font, motion } = themeConfig.variables;

    // 颜色变量
    root.style.setProperty("--theme-bg-primary", colors.bgPrimary);
    root.style.setProperty("--theme-bg-secondary", colors.bgSecondary);
    root.style.setProperty("--theme-bg-tertiary", colors.bgTertiary);
    root.style.setProperty("--theme-bg-hover", colors.bgHover);
    root.style.setProperty("--theme-bg-active", colors.bgActive);

    root.style.setProperty("--theme-text-primary", colors.textPrimary);
    root.style.setProperty("--theme-text-secondary", colors.textSecondary);
    root.style.setProperty("--theme-text-tertiary", colors.textTertiary);
    root.style.setProperty("--theme-text-disabled", colors.textDisabled);

    root.style.setProperty("--theme-accent-primary", colors.accentPrimary);
    root.style.setProperty("--theme-accent-secondary", colors.accentSecondary);
    root.style.setProperty("--theme-accent-hover", colors.accentHover);
    root.style.setProperty("--theme-accent-active", colors.accentActive);

    // RGB 变量用于动画效果
    root.style.setProperty("--theme-accent-primary-rgb", hexToRgb(colors.accentPrimary));
    root.style.setProperty("--theme-accent-secondary-rgb", hexToRgb(colors.accentSecondary));

    root.style.setProperty("--theme-border-primary", colors.borderPrimary);
    root.style.setProperty("--theme-border-secondary", colors.borderSecondary);
    root.style.setProperty("--theme-border-focus", colors.borderFocus);

    root.style.setProperty("--theme-success", colors.success);
    root.style.setProperty("--theme-warning", colors.warning);
    root.style.setProperty("--theme-error", colors.error);
    root.style.setProperty("--theme-info", colors.info);

    root.style.setProperty("--theme-shadow-color", colors.shadowColor);
    root.style.setProperty("--theme-glow-color", colors.glowColor);
    root.style.setProperty("--theme-overlay-bg", colors.overlayBg);

    // 间距变量
    root.style.setProperty("--spacing-xs", spacing.xs);
    root.style.setProperty("--spacing-sm", spacing.sm);
    root.style.setProperty("--spacing-md", spacing.md);
    root.style.setProperty("--spacing-lg", spacing.lg);
    root.style.setProperty("--spacing-xl", spacing.xl);
    root.style.setProperty("--spacing-2xl", spacing["2xl"]);

    // 圆角变量
    root.style.setProperty("--radius-sm", radius.sm);
    root.style.setProperty("--radius-md", radius.md);
    root.style.setProperty("--radius-lg", radius.lg);
    root.style.setProperty("--radius-xl", radius.xl);
    root.style.setProperty("--radius-full", radius.full);

    // 阴影变量
    root.style.setProperty("--shadow-sm", shadow.sm);
    root.style.setProperty("--shadow-md", shadow.md);
    root.style.setProperty("--shadow-lg", shadow.lg);
    root.style.setProperty("--shadow-xl", shadow.xl);

    // 字体变量
    root.style.setProperty("--font-family", font.family);
    root.style.setProperty("--font-size-xs", font.size.xs);
    root.style.setProperty("--font-size-sm", font.size.sm);
    root.style.setProperty("--font-size-base", font.size.base);
    root.style.setProperty("--font-size-lg", font.size.lg);
    root.style.setProperty("--font-size-xl", font.size.xl);
    root.style.setProperty("--font-size-2xl", font.size["2xl"]);
    root.style.setProperty("--font-weight-normal", font.weight.normal);
    root.style.setProperty("--font-weight-medium", font.weight.medium);
    root.style.setProperty("--font-weight-semibold", font.weight.semibold);
    root.style.setProperty("--font-weight-bold", font.weight.bold);

    // 动画变量
    root.style.setProperty("--motion-duration", motion.duration);
    root.style.setProperty("--motion-ease", motion.ease);

    // 特殊效果开关
    if (themeConfig.enableEffects) {
      root.setAttribute("data-theme-effects", "true");
    } else {
      root.removeAttribute("data-theme-effects");
    }
  }, [resolvedTheme, themeConfig, isDark, themeClassName]);

  // 切换主题
  const setTheme = (newTheme: ThemePreset) => {
    updateConfig({ theme: newTheme });
  };

  return {
    theme,
    resolvedTheme,
    themeConfig,
    isDark,
    themeClassName,
    setTheme,
    systemTheme,
  };
}

/**
 * 仅获取当前主题模式（轻量级）
 */
export function useThemeMode(): ThemePreset {
  const { config } = useConfigStore();
  return config.theme;
}

/**
 * 仅获取解析后的主题（轻量级）
 */
export function useResolvedTheme(): ResolvedTheme {
  const theme = useThemeMode();
  return theme as ResolvedTheme;
}
