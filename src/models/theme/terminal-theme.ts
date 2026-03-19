import type { AppConfig } from "@models/config";

export type TerminalAppearance = "light" | "dark";

export type TerminalTheme = {
  background: string;
  foreground: string;
  cursor: string;
  cursorAccent: string;
  selectionBackground: string;
  selectionInactiveBackground: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
};

const TERMINAL_PALETTE = {
  dark: {
    cyan: {
      background: "transparent",
      foreground: "#d6e8ff",
      cursor: "#7dd3fc",
      cursorAccent: "transparent",
      selectionBackground: "rgba(56, 189, 248, 0.28)",
      selectionInactiveBackground: "rgba(59, 130, 246, 0.18)",
      black: "#0f172a",
      red: "#f87171",
      green: "#34d399",
      yellow: "#fbbf24",
      blue: "#60a5fa",
      magenta: "#c084fc",
      cyan: "#22d3ee",
      white: "#cbd5e1",
      brightBlack: "#475569",
      brightRed: "#fca5a5",
      brightGreen: "#6ee7b7",
      brightYellow: "#fcd34d",
      brightBlue: "#93c5fd",
      brightMagenta: "#d8b4fe",
      brightCyan: "#67e8f9",
      brightWhite: "#f8fafc",
    },
    emerald: {
      background: "transparent",
      foreground: "#daf9ec",
      cursor: "#6ee7b7",
      cursorAccent: "transparent",
      selectionBackground: "rgba(52, 211, 153, 0.24)",
      selectionInactiveBackground: "rgba(16, 185, 129, 0.16)",
      black: "#0f172a",
      red: "#fb7185",
      green: "#34d399",
      yellow: "#facc15",
      blue: "#38bdf8",
      magenta: "#e879f9",
      cyan: "#2dd4bf",
      white: "#d1fae5",
      brightBlack: "#4b5563",
      brightRed: "#fda4af",
      brightGreen: "#86efac",
      brightYellow: "#fde047",
      brightBlue: "#7dd3fc",
      brightMagenta: "#f0abfc",
      brightCyan: "#5eead4",
      brightWhite: "#f0fdf4",
    },
    amber: {
      background: "transparent",
      foreground: "#fff1d6",
      cursor: "#fbbf24",
      cursorAccent: "transparent",
      selectionBackground: "rgba(245, 158, 11, 0.24)",
      selectionInactiveBackground: "rgba(217, 119, 6, 0.16)",
      black: "#1c1917",
      red: "#fb7185",
      green: "#4ade80",
      yellow: "#fbbf24",
      blue: "#60a5fa",
      magenta: "#f472b6",
      cyan: "#22d3ee",
      white: "#fde7c5",
      brightBlack: "#57534e",
      brightRed: "#fda4af",
      brightGreen: "#86efac",
      brightYellow: "#fcd34d",
      brightBlue: "#93c5fd",
      brightMagenta: "#f9a8d4",
      brightCyan: "#67e8f9",
      brightWhite: "#fffbeb",
    },
  },
  light: {
    cyan: {
      background: "transparent",
      foreground: "#0f172a",
      cursor: "#0284c7",
      cursorAccent: "transparent",
      selectionBackground: "rgba(14, 165, 233, 0.18)",
      selectionInactiveBackground: "rgba(56, 189, 248, 0.12)",
      black: "#0f172a",
      red: "#dc2626",
      green: "#059669",
      yellow: "#ca8a04",
      blue: "#2563eb",
      magenta: "#9333ea",
      cyan: "#0891b2",
      white: "#e2e8f0",
      brightBlack: "#475569",
      brightRed: "#ef4444",
      brightGreen: "#10b981",
      brightYellow: "#eab308",
      brightBlue: "#3b82f6",
      brightMagenta: "#a855f7",
      brightCyan: "#06b6d4",
      brightWhite: "#ffffff",
    },
    emerald: {
      background: "transparent",
      foreground: "#052e2b",
      cursor: "#059669",
      cursorAccent: "transparent",
      selectionBackground: "rgba(16, 185, 129, 0.18)",
      selectionInactiveBackground: "rgba(52, 211, 153, 0.12)",
      black: "#064e3b",
      red: "#dc2626",
      green: "#059669",
      yellow: "#ca8a04",
      blue: "#2563eb",
      magenta: "#9333ea",
      cyan: "#0f766e",
      white: "#d1fae5",
      brightBlack: "#4b5563",
      brightRed: "#ef4444",
      brightGreen: "#10b981",
      brightYellow: "#eab308",
      brightBlue: "#3b82f6",
      brightMagenta: "#a855f7",
      brightCyan: "#14b8a6",
      brightWhite: "#ffffff",
    },
    amber: {
      background: "transparent",
      foreground: "#3b2203",
      cursor: "#d97706",
      cursorAccent: "transparent",
      selectionBackground: "rgba(245, 158, 11, 0.18)",
      selectionInactiveBackground: "rgba(251, 191, 36, 0.12)",
      black: "#3b2203",
      red: "#dc2626",
      green: "#15803d",
      yellow: "#ca8a04",
      blue: "#2563eb",
      magenta: "#9333ea",
      cyan: "#0f766e",
      white: "#fde7c5",
      brightBlack: "#78716c",
      brightRed: "#ef4444",
      brightGreen: "#22c55e",
      brightYellow: "#eab308",
      brightBlue: "#3b82f6",
      brightMagenta: "#a855f7",
      brightCyan: "#14b8a6",
      brightWhite: "#ffffff",
    },
  },
} as const;

export function resolveTerminalAppearance(config: AppConfig): TerminalAppearance {
  if (config.theme === "dark" || config.theme === "light") {
    return config.theme;
  }
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function resolveTerminalFontFamily(config: AppConfig): string {
  switch (config.fontFamily) {
    case "mono":
      return "JetBrains Mono, Cascadia Code, Consolas, Monaco, monospace";
    case "serif":
      return 'Iowan Old Style, Palatino Linotype, Georgia, serif';
    case "rounded":
      return 'SF Pro Rounded, Nunito, ui-rounded, system-ui, sans-serif';
    case "system":
    default:
      return 'SFMono-Regular, Cascadia Mono, Consolas, Monaco, Menlo, monospace';
  }
}

export function resolveTerminalTheme(config: AppConfig): TerminalTheme {
  const appearance = resolveTerminalAppearance(config);
  return TERMINAL_PALETTE[appearance][config.terminalColorPreset];
}
