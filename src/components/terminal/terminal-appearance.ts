import type { CSSProperties } from "react";
import type { AppConfig } from "@models/config";
import { normalizeTerminalFontSize } from "@models/config";
import { resolveTerminalFontFamily, resolveTerminalTheme } from "@models/theme/terminal-theme";

export type TerminalStatus = "idle" | "connecting" | "connected" | "reconnecting" | "degraded" | "disconnected" | "error";

function readRootThemeVar(name: string, fallback: string) {
  if (typeof window === "undefined") {
    return fallback;
  }

  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function getTerminalTypography(config: AppConfig) {
  const fontSize = normalizeTerminalFontSize(config.terminalFontSize);
  const fontFamily = resolveTerminalFontFamily({
    ...config,
    fontFamily: config.terminalFontFamily,
  });
  const renderFontFamily =
    config.terminalFontFamily === "system"
      ? resolveSystemTerminalFontStack()
      : fontFamily;

  const compactTypography = (() => {
    switch (config.terminalFontFamily) {
      case "mono":
        return fontSize <= 12
          ? { lineHeight: 1, letterSpacing: -1.5 }
          : fontSize <= 14
            ? { lineHeight: 1, letterSpacing: -1.4 }
            : fontSize <= 16
              ? { lineHeight: 1, letterSpacing: -1.3 }
              : { lineHeight: 1, letterSpacing: -1.2 };
      case "rounded":
        return fontSize <= 12
          ? { lineHeight: 1, letterSpacing: -1.6 }
          : fontSize <= 14
            ? { lineHeight: 1, letterSpacing: -1.5 }
            : fontSize <= 16
              ? { lineHeight: 1, letterSpacing: -1.4 }
              : { lineHeight: 1, letterSpacing: -1.3 };
      case "serif":
        return fontSize <= 12
          ? { lineHeight: 1, letterSpacing: -1.2 }
          : fontSize <= 14
            ? { lineHeight: 1, letterSpacing: -1.1 }
            : fontSize <= 16
              ? { lineHeight: 1.01, letterSpacing: -1 }
              : { lineHeight: 1.02, letterSpacing: -0.9 };
      case "system":
      default:
        return fontSize <= 12
          ? { lineHeight: 1, letterSpacing: -1.45 }
          : fontSize <= 14
            ? { lineHeight: 1, letterSpacing: -1.35 }
            : fontSize <= 16
              ? { lineHeight: 1, letterSpacing: -1.25 }
              : { lineHeight: 1, letterSpacing: -1.15 };
    }
  })();

  return {
    fontSize,
    fontFamily,
    renderFontFamily,
    lineHeight: Math.max(1, compactTypography.lineHeight),
    letterSpacing: compactTypography.letterSpacing,
  };
}

function resolveSystemTerminalFontStack() {
  if (typeof navigator === "undefined") {
    return '"JetBrains Mono", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono", monospace';
  }

  const navigatorWithUserAgentData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform = (
    navigatorWithUserAgentData.userAgentData?.platform ??
    navigator.platform ??
    navigator.userAgent
  ).toLowerCase();

  if (platform.includes("mac")) {
    return 'SFMono-Regular, Menlo, Monaco, "JetBrains Mono", monospace';
  }

  if (platform.includes("win")) {
    return '"Cascadia Mono", "Cascadia Code", "JetBrains Mono", Consolas, "Lucida Console", monospace';
  }

  return '"JetBrains Mono", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono", monospace';
}

export function getTerminalThemeOverrides(config: AppConfig) {
  const baseTheme = resolveTerminalTheme(config);
  const solidBackground = readRootThemeVar("--theme-bg-secondary", baseTheme.background);

  return {
    ...baseTheme,
    background: config.lowPerfMode ? solidBackground : "transparent",
    foreground: readRootThemeVar("--theme-text-primary", baseTheme.foreground),
    cursor: readRootThemeVar("--theme-accent-primary", baseTheme.cursor),
    cursorAccent: config.lowPerfMode
      ? solidBackground
      : readRootThemeVar("--theme-bg-primary", baseTheme.cursorAccent),
  };
}

export function getTerminalFrameClasses(lowPerfMode = false) {
  return {
    wrapper: "flex h-full min-h-0 flex-col bg-transparent p-0",
    shell:
      lowPerfMode
        ? "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border border-[color:var(--ws-card-border)] bg-[color:var(--theme-bg-secondary)] text-[color:var(--ws-terminal-text)] shadow-none"
        : "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border border-[color:var(--ws-card-border)] bg-[image:var(--ws-terminal-bg)] text-[color:var(--ws-terminal-text)] shadow-[var(--ws-card-soft-shadow)]",
    body:
      lowPerfMode
        ? "relative min-h-0 flex-1 overflow-hidden bg-[color:var(--theme-bg-secondary)]"
        : "relative min-h-0 flex-1 overflow-hidden bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_12%,transparent)]",
    host: "terminal-shell-host h-full w-full px-1.5 pt-1.5 pb-3",
  };
}

export function getTerminalSearchDecorations(theme: AppConfig["theme"]) {
  const matchFallback = theme === "high-contrast" ? "var(--theme-text-primary)" : "var(--theme-success)";
  const infoFallback = theme === "high-contrast" ? "var(--theme-text-primary)" : "var(--theme-info)";
  const warningFallback = "var(--theme-warning)";

  return {
    matchBackground: readRootThemeVar("--theme-success", matchFallback),
    matchBorder: readRootThemeVar("--theme-info", infoFallback),
    matchOverviewRuler: readRootThemeVar("--theme-info", infoFallback),
    activeMatchBackground: readRootThemeVar("--theme-warning", warningFallback),
    activeMatchBorder: readRootThemeVar("--theme-warning", warningFallback),
    activeMatchColorOverviewRuler: readRootThemeVar("--theme-warning", warningFallback),
  };
}

export function getTerminalTabbarClasses() {
  return {
    wrapper:
      "relative flex min-h-9 shrink-0 items-center gap-1.5 bg-transparent px-0 py-0",
    tabsRow: "relative z-10 flex min-w-0 flex-1 flex-wrap items-center gap-1 content-center",
    actionsRow: "relative z-10 flex shrink-0 items-center justify-end gap-1 self-center",
    glow:
      "pointer-events-none absolute inset-x-0 top-0 h-full bg-[linear-gradient(180deg,color-mix(in_srgb,var(--theme-accent-primary)_5%,transparent),transparent_72%)] opacity-40",
    emptyTab:
      "flex h-7 min-w-[68px] items-center justify-center rounded-md border border-[color:var(--ws-card-border)] bg-[color:var(--ws-card-bg)] px-2.5 text-center text-[11px] font-medium text-[color:var(--theme-text-primary)]",
    tabBase: "group flex h-7 shrink-0 items-center gap-1 rounded-md border border-transparent px-1 text-xs transition-all",
    tabActive: "border-[color:var(--ws-card-border-hover)] bg-[color:var(--ws-card-hover-bg)] text-[color:var(--theme-text-primary)] shadow-[var(--ws-tab-active-highlight)]",
    tabIdle: "bg-transparent text-[color:var(--theme-text-secondary)] hover:border-[color:var(--ws-card-border)] hover:bg-[color:var(--ws-card-bg)] hover:text-[color:var(--theme-text-primary)]",
    tabButton: "flex h-5 min-w-0 max-w-[9rem] items-center gap-1.5 rounded-sm px-1.5 text-[11px] font-medium",
    tabClose:
      "flex h-5 w-5 items-center justify-center rounded-sm text-[color:var(--theme-text-tertiary)] transition-colors hover:bg-[color:var(--ws-card-bg)] hover:text-[color:var(--theme-text-primary)]",
    createButton:
      "ml-1 flex h-7 w-7 items-center justify-center rounded-md border border-[color:var(--ws-card-border)] bg-[color:var(--ws-card-bg)] text-[color:var(--theme-text-secondary)] transition-all hover:bg-[color:var(--ws-card-hover-bg)] hover:text-[color:var(--theme-text-primary)]",
    actionButton:
      "flex h-7 items-center justify-center rounded-md border border-[color:var(--ws-card-border)] bg-[color:var(--ws-card-bg)] px-2 text-[11px] font-medium text-[color:var(--theme-text-secondary)] transition-all hover:bg-[color:var(--ws-card-hover-bg)] hover:text-[color:var(--theme-text-primary)]",
    iconButton:
      "flex h-7 w-7 items-center justify-center rounded-md border border-[color:var(--ws-card-border)] bg-[color:var(--ws-card-bg)] text-[color:var(--theme-text-secondary)] transition-all hover:bg-[color:var(--ws-card-hover-bg)] hover:text-[color:var(--theme-text-primary)]",
  };
}

export function getTerminalPreviewTextStyle(fontPreviewStyle: CSSProperties, fontSize: number): CSSProperties {
  const resolvedFontSize = normalizeTerminalFontSize(fontSize);
  const resolvedLineHeight =
    resolvedFontSize <= 14 ? 1 : resolvedFontSize <= 16 ? 1.01 : 1.02;

  return {
    ...fontPreviewStyle,
    fontSize: `${resolvedFontSize}px`,
    lineHeight: resolvedLineHeight,
    letterSpacing: "-0.11em",
    WebkitFontSmoothing: "antialiased",
    MozOsxFontSmoothing: "grayscale",
  };
}

export function getTerminalStatusStyles(status: TerminalStatus) {
  switch (status) {
    case "connected":
      return {
        dot: "bg-[color:var(--theme-success)] shadow-[0_0_8px_color-mix(in_srgb,var(--theme-success)_46%,transparent)]",
        badge:
          "border-[color:color-mix(in_srgb,var(--theme-success)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-success)_8%,transparent)]",
        icon: "text-[color:var(--theme-success)]",
      };
    case "connecting":
    case "reconnecting":
      return {
        dot: "bg-[color:var(--theme-warning)] shadow-[0_0_8px_color-mix(in_srgb,var(--theme-warning)_46%,transparent)] animate-pulse",
        badge:
          "border-[color:color-mix(in_srgb,var(--theme-warning)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_8%,transparent)]",
        icon: "text-[color:var(--theme-warning)]",
      };
    case "degraded":
      return {
        dot: "bg-[color:var(--theme-warning)] shadow-[0_0_8px_color-mix(in_srgb,var(--theme-warning)_46%,transparent)] animate-pulse",
        badge:
          "border-[color:color-mix(in_srgb,var(--theme-warning)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-warning)_8%,transparent)]",
        icon: "text-[color:var(--theme-warning)]",
      };
    case "error":
      return {
        dot: "bg-[color:var(--theme-error)] shadow-[0_0_8px_color-mix(in_srgb,var(--theme-error)_46%,transparent)]",
        badge:
          "border-[color:color-mix(in_srgb,var(--theme-error)_18%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_8%,transparent)]",
        icon: "text-[color:var(--theme-error)]",
      };
    case "disconnected":
    case "idle":
    default:
      return {
        dot: "bg-[color:var(--theme-text-disabled)] shadow-[0_0_8px_color-mix(in_srgb,var(--theme-text-disabled)_36%,transparent)]",
        badge:
          "border-[color:color-mix(in_srgb,var(--theme-border-primary)_72%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_22%,transparent)]",
        icon: "text-[color:var(--theme-text-secondary)]",
      };
  }
}
