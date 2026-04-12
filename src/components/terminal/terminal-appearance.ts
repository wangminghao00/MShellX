import type { CSSProperties } from "react";
import type { AppConfig } from "@models/config";
import { normalizeTerminalFontSize } from "@models/config";
import { resolveTerminalFontFamily, resolveTerminalTheme } from "@models/theme/terminal-theme";

export type TerminalStatus =
  | "idle"
  | "connecting"
  | "closing"
  | "close_failed"
  | "connected"
  | "reconnecting"
  | "degraded"
  | "disconnected"
  | "error";

type TerminalBackgroundVisual = {
  shellBackground: string;
  shellBorder: string;
  bodyFallback: string;
  baseBackgroundImage: string;
  overlayRadial: string;
  overlayNoise: string;
  topLine: string;
  bottomShade: string;
  accent: string;
};

const TERMINAL_BACKGROUND_VISUALS: Record<
  AppConfig["terminalBackgroundPreset"],
  TerminalBackgroundVisual
> = {
  graphite: {
    shellBackground: "#0b111b",
    shellBorder: "#2a3342",
    bodyFallback: "#0b111b",
    baseBackgroundImage:
      "radial-gradient(54rem circle at 14% 18%, rgba(148, 163, 184, 0.2), transparent 58%), linear-gradient(155deg, #101726 0%, #0d1420 46%, #0a111c 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(203, 213, 225, 0.07), transparent 26%), linear-gradient(180deg, rgba(203, 213, 225, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(226, 232, 240, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(203, 213, 225, 0.16)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(2, 6, 23, 0.3))",
    accent: "#94a3b8",
  },
  midnight: {
    shellBackground: "#090d17",
    shellBorder: "#293245",
    bodyFallback: "#090d17",
    baseBackgroundImage:
      "radial-gradient(52rem circle at 84% 14%, rgba(147, 51, 234, 0.16), transparent 58%), radial-gradient(44rem circle at 18% 18%, rgba(59, 130, 246, 0.18), transparent 56%), linear-gradient(154deg, #080c16 0%, #101427 44%, #151a33 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(129, 140, 248, 0.08), transparent 26%), linear-gradient(180deg, rgba(129, 140, 248, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(191, 219, 254, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(191, 219, 254, 0.16)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(3, 7, 18, 0.32))",
    accent: "#818cf8",
  },
  forest: {
    shellBackground: "#08140f",
    shellBorder: "#224137",
    bodyFallback: "#08140f",
    baseBackgroundImage:
      "radial-gradient(52rem circle at 14% 20%, rgba(16, 185, 129, 0.24), transparent 58%), radial-gradient(42rem circle at 84% 14%, rgba(45, 212, 191, 0.16), transparent 56%), linear-gradient(154deg, #07120d 0%, #0c1d16 44%, #10261d 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(110, 231, 183, 0.08), transparent 26%), linear-gradient(180deg, rgba(110, 231, 183, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(167, 243, 208, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(167, 243, 208, 0.16)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(4, 12, 9, 0.28))",
    accent: "#34d399",
  },
  ocean: {
    shellBackground: "#081426",
    shellBorder: "#244065",
    bodyFallback: "#081426",
    baseBackgroundImage:
      "radial-gradient(54rem circle at 18% 18%, rgba(14, 165, 233, 0.26), transparent 58%), radial-gradient(44rem circle at 86% 14%, rgba(56, 189, 248, 0.18), transparent 56%), linear-gradient(154deg, #061226 0%, #0d2139 44%, #133150 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(125, 211, 252, 0.09), transparent 26%), linear-gradient(180deg, rgba(125, 211, 252, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(186, 230, 253, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(186, 230, 253, 0.18)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(3, 15, 34, 0.28))",
    accent: "#38bdf8",
  },
  violet: {
    shellBackground: "#120b1f",
    shellBorder: "#3e2f66",
    bodyFallback: "#120b1f",
    baseBackgroundImage:
      "radial-gradient(54rem circle at 14% 18%, rgba(168, 85, 247, 0.24), transparent 58%), radial-gradient(42rem circle at 84% 14%, rgba(244, 114, 182, 0.14), transparent 58%), linear-gradient(154deg, #120a20 0%, #1d1233 44%, #28174a 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(216, 180, 254, 0.09), transparent 26%), linear-gradient(180deg, rgba(216, 180, 254, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(233, 213, 255, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(233, 213, 255, 0.18)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(14, 6, 26, 0.3))",
    accent: "#c084fc",
  },
  slate: {
    shellBackground: "#111827",
    shellBorder: "#334155",
    bodyFallback: "#111827",
    baseBackgroundImage:
      "radial-gradient(50rem circle at 18% 18%, rgba(100, 116, 139, 0.22), transparent 58%), radial-gradient(42rem circle at 84% 14%, rgba(148, 163, 184, 0.16), transparent 58%), linear-gradient(154deg, #0f172a 0%, #1e293b 44%, #334155 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(203, 213, 225, 0.08), transparent 26%), linear-gradient(180deg, rgba(203, 213, 225, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(226, 232, 240, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(226, 232, 240, 0.16)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(2, 6, 23, 0.28))",
    accent: "#94a3b8",
  },
  carbon: {
    shellBackground: "#0a0d12",
    shellBorder: "#2a3038",
    bodyFallback: "#0a0d12",
    baseBackgroundImage:
      "radial-gradient(48rem circle at 82% 14%, rgba(107, 114, 128, 0.14), transparent 58%), radial-gradient(50rem circle at 16% 18%, rgba(148, 163, 184, 0.12), transparent 62%), linear-gradient(152deg, #090c11 0%, #0f141c 48%, #171d27 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(226, 232, 240, 0.06), transparent 28%), linear-gradient(180deg, rgba(226, 232, 240, 0.02), transparent 30%)",
    overlayNoise: "radial-gradient(rgba(226, 232, 240, 0.1) 0.55px, transparent 0.55px)",
    topLine: "rgba(203, 213, 225, 0.14)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(3, 7, 16, 0.34))",
    accent: "#9ca3af",
  },
  aurora: {
    shellBackground: "#07121c",
    shellBorder: "#2b4c5f",
    bodyFallback: "#07121c",
    baseBackgroundImage:
      "radial-gradient(56rem circle at 16% 22%, rgba(20, 184, 166, 0.24), transparent 56%), radial-gradient(44rem circle at 86% 14%, rgba(99, 102, 241, 0.2), transparent 58%), linear-gradient(154deg, #06111d 0%, #0b1f2f 44%, #123049 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(94, 234, 212, 0.09), transparent 26%), linear-gradient(180deg, rgba(94, 234, 212, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(167, 243, 208, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(153, 246, 228, 0.17)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(2, 12, 22, 0.32))",
    accent: "#2dd4bf",
  },
  ember: {
    shellBackground: "#150d08",
    shellBorder: "#563222",
    bodyFallback: "#150d08",
    baseBackgroundImage:
      "radial-gradient(52rem circle at 14% 20%, rgba(249, 115, 22, 0.28), transparent 56%), radial-gradient(40rem circle at 84% 16%, rgba(239, 68, 68, 0.2), transparent 58%), linear-gradient(154deg, #120905 0%, #25120a 46%, #3a1b0e 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(251, 146, 60, 0.11), transparent 26%), linear-gradient(180deg, rgba(251, 146, 60, 0.04), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(254, 215, 170, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(253, 186, 116, 0.2)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(16, 6, 3, 0.34))",
    accent: "#fb923c",
  },
  polar: {
    shellBackground: "#081625",
    shellBorder: "#2b4868",
    bodyFallback: "#081625",
    baseBackgroundImage:
      "radial-gradient(54rem circle at 18% 18%, rgba(148, 163, 184, 0.2), transparent 56%), radial-gradient(42rem circle at 84% 14%, rgba(56, 189, 248, 0.16), transparent 58%), linear-gradient(154deg, #071221 0%, #10273d 44%, #17374f 100%)",
    overlayRadial:
      "radial-gradient(circle at top, rgba(186, 230, 253, 0.09), transparent 26%), linear-gradient(180deg, rgba(186, 230, 253, 0.03), transparent 28%)",
    overlayNoise: "radial-gradient(rgba(226, 232, 240, 0.12) 0.55px, transparent 0.55px)",
    topLine: "rgba(186, 230, 253, 0.18)",
    bottomShade: "linear-gradient(180deg, transparent, rgba(3, 10, 20, 0.3))",
    accent: "#7dd3fc",
  },
};

export function getTerminalBackgroundPresetVisual(
  preset: AppConfig["terminalBackgroundPreset"],
) {
  return TERMINAL_BACKGROUND_VISUALS[preset];
}

export type TerminalChromePalette = {
  shellBackground: string;
  shellBorder: string;
  shellText: string;
  bodyBackground: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;
  link: string;
  linkHover: string;
  cursorOutline: string;
  cursorBlockBackground: string;
  cursorBlockForeground: string;
  statusBadgeBackground: string;
};

function resolveSystemTerminalFontStack() {
  if (typeof navigator === "undefined") {
    return '"Cascadia Mono", "JetBrains Mono", "Consolas", "Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace';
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
    return '"SF Mono", "Menlo", "Monaco", "Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace';
  }

  if (platform.includes("win")) {
    return '"Cascadia Mono", "Consolas", "JetBrains Mono", "Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace';
  }

  return '"JetBrains Mono", "DejaVu Sans Mono", "Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace';
}

function withAlpha(hexColor: string, alpha: number, fallback: string) {
  const source = /^#[0-9a-fA-F]{6}$/.test(hexColor) ? hexColor : fallback;
  const r = Number.parseInt(source.slice(1, 3), 16);
  const g = Number.parseInt(source.slice(3, 5), 16);
  const b = Number.parseInt(source.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveForegroundColor(config: AppConfig) {
  return resolveTerminalTheme(config).foreground;
}

function resolveBackgroundImage(
  config: AppConfig,
  customBackgroundUrl: string | null,
  visual: TerminalBackgroundVisual,
) {
  if (
    config.terminalBackgroundMode === "custom-image" &&
    customBackgroundUrl &&
    customBackgroundUrl.trim().length > 0
  ) {
    return `url("${customBackgroundUrl.replace(/"/g, "%22")}")`;
  }
  return visual.baseBackgroundImage;
}

export function getTerminalBackgroundVisual(config: AppConfig) {
  return getTerminalBackgroundPresetVisual(config.terminalBackgroundPreset);
}

export function getTerminalBackgroundPresetPreview(
  preset: AppConfig["terminalBackgroundPreset"],
) {
  return getTerminalBackgroundPresetVisual(preset).baseBackgroundImage;
}

export function getTerminalTypography(config: AppConfig) {
  const fontSize = normalizeTerminalFontSize(config.terminalFontSize);
  const fontFamily = resolveTerminalFontFamily(config);
  const renderFontFamily =
    config.terminalFontFamily === "system"
      ? resolveSystemTerminalFontStack()
      : fontFamily;

  const compactTypography =
    fontSize <= 14
      ? { lineHeight: 1, letterSpacing: 0 }
      : fontSize <= 16
        ? { lineHeight: 1.01, letterSpacing: 0 }
        : { lineHeight: 1.02, letterSpacing: 0 };

  return {
    fontSize,
    fontFamily,
    renderFontFamily,
    lineHeight: Math.max(1, compactTypography.lineHeight),
    letterSpacing: compactTypography.letterSpacing,
  };
}

export function getTerminalChromePalette(config: AppConfig): TerminalChromePalette {
  const visual = getTerminalBackgroundVisual(config);
  const foreground = resolveForegroundColor(config);

  return {
    shellBackground: visual.shellBackground,
    shellBorder: visual.shellBorder,
    shellText: foreground,
    bodyBackground: visual.bodyFallback,
    scrollbarThumb: withAlpha(foreground, 0.16, "#d6e8ff"),
    scrollbarThumbHover: withAlpha(foreground, 0.28, "#d6e8ff"),
    link: visual.accent,
    linkHover: withAlpha(visual.accent, 0.85, visual.accent),
    cursorOutline: withAlpha(foreground, 0.22, "#d6e8ff"),
    cursorBlockBackground: withAlpha(foreground, 0.85, "#d6e8ff"),
    cursorBlockForeground: "#020617",
    statusBadgeBackground: withAlpha(visual.shellBackground, 0.94, "rgba(11, 17, 27, 0.94)"),
  };
}

export function getTerminalFrameStyles(
  config: AppConfig,
  customBackgroundUrl: string | null,
) {
  const visual = getTerminalBackgroundVisual(config);
  const palette = getTerminalChromePalette(config);
  const backgroundImage = resolveBackgroundImage(config, customBackgroundUrl, visual);

  return {
    shell: {
      borderColor: palette.shellBorder,
      backgroundColor: palette.shellBackground,
      color: palette.shellText,
    } satisfies CSSProperties,
    body: {
      backgroundColor: palette.bodyBackground,
      backgroundImage: config.lowPerfMode ? "none" : backgroundImage,
      backgroundPosition: "center center",
      backgroundRepeat: "no-repeat",
      backgroundSize: "cover",
    } satisfies CSSProperties,
    statusBadge: {
      background: palette.statusBadgeBackground,
      color: palette.shellText,
    } satisfies CSSProperties,
    overlayRadial: visual.overlayRadial,
    overlayNoise: visual.overlayNoise,
    topLine: visual.topLine,
    bottomShade: visual.bottomShade,
  };
}

export function getTerminalThemeOverrides(config: AppConfig) {
  const baseTheme = resolveTerminalTheme(config);
  const lowPerfBackground = getTerminalBackgroundVisual(config).bodyFallback;

  return {
    ...baseTheme,
    background: config.lowPerfMode ? lowPerfBackground : "transparent",
    cursorAccent: config.lowPerfMode ? lowPerfBackground : "transparent",
  };
}

export function getTerminalFrameClasses(lowPerfMode = false) {
  return {
    wrapper: "flex h-full min-h-0 flex-col bg-transparent p-0",
    shell:
      lowPerfMode
        ? "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border shadow-none"
        : "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px] border shadow-[0_14px_32px_rgba(3,8,16,0.42)]",
    body:
      lowPerfMode
        ? "relative min-h-0 flex-1 overflow-hidden"
        : "relative min-h-0 flex-1 overflow-hidden",
    host: "terminal-shell-host h-full w-full px-1.5 pt-1.5 pb-3",
  };
}

export function getTerminalSearchDecorations(
  terminalBackgroundPreset: AppConfig["terminalBackgroundPreset"],
) {
  const accent = TERMINAL_BACKGROUND_VISUALS[terminalBackgroundPreset].accent;
  return {
    matchBackground: withAlpha(accent, 0.34, "rgba(56, 189, 248, 0.34)"),
    matchBorder: accent,
    matchOverviewRuler: accent,
    activeMatchBackground: "rgba(251, 191, 36, 0.34)",
    activeMatchBorder: "#fbbf24",
    activeMatchColorOverviewRuler: "#fbbf24",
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

export function getTerminalPreviewTextStyle(
  fontPreviewStyle: CSSProperties,
  fontSize: number,
): CSSProperties {
  const resolvedFontSize = normalizeTerminalFontSize(fontSize);
  const resolvedLineHeight =
    resolvedFontSize <= 14 ? 1 : resolvedFontSize <= 16 ? 1.01 : 1.02;

  return {
    ...fontPreviewStyle,
    fontSize: `${resolvedFontSize}px`,
    lineHeight: resolvedLineHeight,
    letterSpacing: "-0.16em",
    WebkitFontSmoothing: "antialiased",
    MozOsxFontSmoothing: "grayscale",
  };
}

export function getTerminalStatusStyles(status: TerminalStatus) {
  switch (status) {
    case "connected":
      return {
        dot: "bg-[#34d399] shadow-[0_0_8px_rgba(52,211,153,0.52)]",
        badge: "border-[rgba(52,211,153,0.28)] bg-[rgba(52,211,153,0.12)]",
        icon: "text-[#34d399]",
      };
    case "connecting":
    case "reconnecting":
      return {
        dot: "bg-[#fbbf24] shadow-[0_0_8px_rgba(251,191,36,0.52)] animate-pulse",
        badge: "border-[rgba(251,191,36,0.28)] bg-[rgba(251,191,36,0.12)]",
        icon: "text-[#fbbf24]",
      };
    case "closing":
      return {
        dot: "bg-[#60a5fa] shadow-[0_0_8px_rgba(96,165,250,0.5)] animate-pulse",
        badge: "border-[rgba(96,165,250,0.28)] bg-[rgba(96,165,250,0.12)]",
        icon: "text-[#60a5fa]",
      };
    case "degraded":
      return {
        dot: "bg-[#f59e0b] shadow-[0_0_8px_rgba(245,158,11,0.5)] animate-pulse",
        badge: "border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.12)]",
        icon: "text-[#f59e0b]",
      };
    case "close_failed":
    case "error":
      return {
        dot: "bg-[#fb7185] shadow-[0_0_8px_rgba(251,113,133,0.52)]",
        badge: "border-[rgba(251,113,133,0.3)] bg-[rgba(251,113,133,0.12)]",
        icon: "text-[#fb7185]",
      };
    case "disconnected":
    case "idle":
    default:
      return {
        dot: "bg-[#94a3b8] shadow-[0_0_8px_rgba(148,163,184,0.36)]",
        badge: "border-[rgba(148,163,184,0.24)] bg-[rgba(148,163,184,0.12)]",
        icon: "text-[#94a3b8]",
      };
  }
}
