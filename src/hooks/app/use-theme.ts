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
import { applyThemeCssVars, createThemeCssVars } from "@models/theme/css-vars";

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

    applyThemeCssVars(root.style, createThemeCssVars(themeConfig.variables));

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
