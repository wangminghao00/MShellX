import { DEFAULT_CONFIG, type AppConfig } from "@models/config";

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

function isHexColor(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

const TERMINAL_BASE_THEME = {
  selectionBackground: "rgba(88, 91, 112, 0.42)",
  selectionInactiveBackground: "rgba(88, 91, 112, 0.26)",
  palette: {
    black: "#45475a",
    red: "#f38ba8",
    green: "#a6e3a1",
    yellow: "#f9e2af",
    blue: "#89b4fa",
    magenta: "#f5c2e7",
    cyan: "#94e2d5",
    white: "#bac2de",
    brightBlack: "#585b70",
    brightRed: "#f38ba8",
    brightGreen: "#a6e3a1",
    brightYellow: "#f9e2af",
    brightBlue: "#89b4fa",
    brightMagenta: "#f5c2e7",
    brightCyan: "#94e2d5",
    brightWhite: "#a6adc8",
  },
} as const;

const TERMINAL_MONO_STACK =
  '"Cascadia Mono", "JetBrains Mono", "Consolas", "Sarasa Mono SC", "Noto Sans Mono CJK SC", monospace';

export function resolveTerminalFontFamily(config: AppConfig): string {
  switch (config.terminalFontFamily) {
    case "mono":
      return TERMINAL_MONO_STACK;
    case "serif":
      return '"Iosevka Term Slab", "Sarasa Mono SC", "Cascadia Mono", "Noto Sans Mono CJK SC", monospace';
    case "rounded":
      return '"Maple Mono NF CN", "Sarasa Mono SC", "Cascadia Mono", "Noto Sans Mono CJK SC", monospace';
    case "system":
    default:
      return TERMINAL_MONO_STACK;
  }
}

export function resolveTerminalTheme(config: AppConfig): TerminalTheme {
  const foreground = isHexColor(config.terminalForegroundColor)
    ? config.terminalForegroundColor.toLowerCase()
    : DEFAULT_CONFIG.terminalForegroundColor;

  return {
    background: "transparent",
    foreground,
    cursor: foreground,
    cursorAccent: "#0b111b",
    selectionBackground: TERMINAL_BASE_THEME.selectionBackground,
    selectionInactiveBackground: TERMINAL_BASE_THEME.selectionInactiveBackground,
    ...TERMINAL_BASE_THEME.palette,
  };
}
