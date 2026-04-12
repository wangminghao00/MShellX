"use client";

export type ShellEventPayload = {
  seq: number;
  sessionId: string;
  kind: "stdout" | "stderr" | "lifecycle";
  data: string;
};

export type TerminalEventSnapshot = {
  events: ShellEventPayload[];
};

export type PendingWorkingDirectorySync =
  | {
      source: "cd" | "pwd";
      expectedPath?: string | null;
    }
  | null;

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "degraded"
  | "disconnected"
  | "error";

export type TerminalViewProps = {
  sessionId?: string;
  transcriptContent?: string;
  initialStatus?: ConnectionStatus;
  layoutVersion?: string | number;
  visible?: boolean;
  evictionPolicy?: "disposeWhenHidden" | "keepAlive";
  searchOpen?: boolean;
  searchQuery?: string;
  onSearchResultsChange?: (payload: {
    activeMatchIndex: number;
    matchCount: number;
  }) => void;
  onCommandSubmit?: (command: string) => void;
  initialWorkingDirectory?: string;
  homeDirectory?: string;
  onCdCommand?: (targetPath: string | null) => void;
  onPwdCommand?: (currentPath: string) => void;
  onSessionMissing?: (sessionId: string, message: string) => void;
};

export type TerminalHandle = {
  focusTerminal: () => void;
  findNext: () => void;
  findPrevious: () => void;
  clearSearch: () => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  applyHistoryCommand: (command: string, submit?: boolean) => void;
};

export type Disposable = { dispose: () => void };

export type FitAddonLike = {
  fit: () => void;
};

export type SearchDecorationOptions = {
  matchBackground?: string;
  matchBorder?: string;
  matchOverviewRuler: string;
  activeMatchBackground?: string;
  activeMatchBorder?: string;
  activeMatchColorOverviewRuler: string;
};

export type SearchAddonLike = {
  findNext: (
    term: string,
    options?: {
      incremental?: boolean;
      decorations?: SearchDecorationOptions;
    },
  ) => boolean;
  findPrevious: (
    term: string,
    options?: {
      incremental?: boolean;
      decorations?: SearchDecorationOptions;
    },
  ) => boolean;
  clearDecorations: () => void;
  clearActiveDecoration: () => void;
  onDidChangeResults: (
    callback: (results: { resultIndex: number; resultCount: number }) => void,
  ) => Disposable;
};

export type XtermAddonLike = {
  activate: (terminal: unknown) => void;
  dispose: () => void;
};

export type XtermLike = {
  write: (data: string) => void;
  clear: () => void;
  reset: () => void;
  scrollLines?: (amount: number) => void;
  focus?: () => void;
  dispose: () => void;
  open: (element: HTMLElement) => void;
  loadAddon: (addon: XtermAddonLike) => void;
  attachCustomKeyEventHandler?: (handler: (event: KeyboardEvent) => boolean) => void;
  onData: (callback: (data: string) => void) => Disposable;
  onSelectionChange: (callback: () => void) => Disposable;
  getSelection: () => string;
  options: {
    overviewRulerWidth?: number;
    rightClickSelectsWord?: boolean;
    scrollback?: number;
    tabStopWidth?: number;
    windowsMode?: boolean;
    cursorBlink?: boolean;
    cursorInactiveStyle?: string;
    cursorStyle?: string;
    fontFamily?: string;
    fontSize?: number;
    lineHeight?: number;
    letterSpacing?: number;
    scrollSensitivity?: number;
    theme?: unknown;
  };
  rows: number;
  cols: number;
};
