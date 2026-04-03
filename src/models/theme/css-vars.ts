import type { ThemeColors, ThemeVariables } from "./schema";

export type ThemeCssVarMap = Record<string, string>;

export function hexToRgb(hex: string) {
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

export function createThemeColorCssVars(colors: ThemeColors): ThemeCssVarMap {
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

export function createThemeCssVars(variables: ThemeVariables): ThemeCssVarMap {
  const { colors, spacing, radius, shadow, font, motion } = variables;

  return {
    ...createThemeColorCssVars(colors),
    "--spacing-xs": spacing.xs,
    "--spacing-sm": spacing.sm,
    "--spacing-md": spacing.md,
    "--spacing-lg": spacing.lg,
    "--spacing-xl": spacing.xl,
    "--spacing-2xl": spacing["2xl"],
    "--radius-sm": radius.sm,
    "--radius-md": radius.md,
    "--radius-lg": radius.lg,
    "--radius-xl": radius.xl,
    "--radius-full": radius.full,
    "--shadow-sm": shadow.sm,
    "--shadow-md": shadow.md,
    "--shadow-lg": shadow.lg,
    "--shadow-xl": shadow.xl,
    "--font-family": font.family,
    "--font-size-xs": font.size.xs,
    "--font-size-sm": font.size.sm,
    "--font-size-base": font.size.base,
    "--font-size-lg": font.size.lg,
    "--font-size-xl": font.size.xl,
    "--font-size-2xl": font.size["2xl"],
    "--font-weight-normal": font.weight.normal,
    "--font-weight-medium": font.weight.medium,
    "--font-weight-semibold": font.weight.semibold,
    "--font-weight-bold": font.weight.bold,
    "--motion-duration": motion.duration,
    "--motion-ease": motion.ease,
  };
}

export function applyThemeCssVars(
  style: CSSStyleDeclaration,
  variables: ThemeCssVarMap,
) {
  for (const [name, value] of Object.entries(variables)) {
    style.setProperty(name, value);
  }
}
