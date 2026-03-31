"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG } from "@models/config";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { cn } from "@utils/cn";
import { normalizeRemotePath } from "@utils/workspace-path";
import { useI18n } from "@hooks/app/use-i18n";
import { useShallow } from "zustand/react/shallow";
import {
  getTerminalFrameClasses,
  getTerminalStatusStyles,
  getTerminalThemeOverrides,
  getTerminalTypography,
} from "./terminal-appearance";
import { TerminalViewGlobalStyles } from "./terminal-view-global-styles";
import type {
  ConnectionStatus,
  FitAddonLike,
  PendingWorkingDirectorySync,
  SearchAddonLike,
  TerminalHandle,
  TerminalViewProps,
  XtermLike,
} from "./terminal-view-types";
import {
  initializedShellSessions,
  mapInitialStatus,
  shouldBootstrapTerminal,
} from "./terminal-view-utils";
import { finalizeTerminalBootstrap } from "./terminal-bootstrap";
import { useTerminalShellSync } from "./use-terminal-shell-sync";
import { useTerminalSearchControls } from "./use-terminal-search-controls";
import { useTerminalInputSync } from "./use-terminal-input-sync";
import "xterm/css/xterm.css";

export type { TerminalHandle } from "./terminal-view-types";

export const TerminalView = forwardRef<TerminalHandle, TerminalViewProps>(function TerminalView({
  sessionId,
  initialStatus,
  layoutVersion,
  searchOpen,
  searchQuery,
  onSearchResultsChange,
  onCommandSubmit,
  initialWorkingDirectory,
  homeDirectory,
  onCdCommand,
  onPwdCommand,
  onSessionMissing,
}: TerminalViewProps, ref) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<XtermLike | null>(null);
  const fitAddonRef = useRef<FitAddonLike | null>(null);
  const searchAddonRef = useRef<SearchAddonLike | null>(null);
  const hasConnectedMessageRef = useRef(false);
  const hasPromptKickRef = useRef(false);
  const hasBootstrappedRef = useRef(false);
  const suppressBootstrapOutputRef = useRef(!initializedShellSessions.has(sessionId));
  const bootstrapOutputRef = useRef("");
  const lastShellEventSeqRef = useRef(0);
  const commandBufferRef = useRef("");
  const escapeSequenceRef = useRef(false);
  const pendingWorkingDirectorySyncRef = useRef<PendingWorkingDirectorySync>(null);
  const shellOutputBufferRef = useRef("");
  const workingDirectoryRef = useRef(initialWorkingDirectory ? normalizeRemotePath(initialWorkingDirectory) : "/");
  const homeDirectoryRef = useRef(homeDirectory ? normalizeRemotePath(homeDirectory) : workingDirectoryRef.current);
  const connectionTimeoutRef = useRef<number | null>(null);
  const missingSessionHandledRef = useRef(false);
  const [terminalEpoch, setTerminalEpoch] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(mapInitialStatus(initialStatus));
  const connectionStatusRef = useRef<ConnectionStatus>(mapInitialStatus(initialStatus));
  const terminalConfig = useConfigStore(
    useShallow((state) => ({
      theme: state.config.theme,
      terminalMouseWheelSpeed: state.config.terminalMouseWheelSpeed,
      terminalCopyOnSelect: state.config.terminalCopyOnSelect,
      terminalRightClickPaste: state.config.terminalRightClickPaste,
      terminalFontFamily: state.config.terminalFontFamily,
      terminalFontSize: state.config.terminalFontSize,
      terminalColorPreset: state.config.terminalColorPreset,
      lowPerfMode: state.config.lowPerfMode,
    })),
  );
  const resolvedTerminalConfig = useMemo(
    () => ({ ...DEFAULT_CONFIG, ...terminalConfig }),
    [terminalConfig],
  );
  const TERMINAL_SCROLLBACK_LINES = resolvedTerminalConfig.lowPerfMode ? 800 : 5000;
  const shouldLoadSearchAddon = true;
  const shouldLoadWebLinksAddon = !resolvedTerminalConfig.lowPerfMode;

  const terminalTheme = useMemo(() => getTerminalThemeOverrides(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const { fontSize, lineHeight, renderFontFamily, letterSpacing } = useMemo(() => getTerminalTypography(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const frame = useMemo(
    () => getTerminalFrameClasses(resolvedTerminalConfig.lowPerfMode),
    [resolvedTerminalConfig.lowPerfMode],
  );
  const statusStyle = useMemo(() => getTerminalStatusStyles(connectionStatus), [connectionStatus]);
  const { clearSearchResults, scheduleSearch } = useTerminalSearchControls({
    searchAddonRef,
    searchOpen: searchOpen ?? false,
    searchQuery,
    theme: terminalConfig.theme,
    shouldLoadSearchAddon,
    terminalEpoch,
    onSearchResultsChange,
  });

  const handleMissingSession = useCallback(
    (message: string) => {
      if (missingSessionHandledRef.current) {
        return;
      }

      missingSessionHandledRef.current = true;
      connectionStatusRef.current = "error";
      setConnectionStatus("error");
      onSessionMissing?.(sessionId, message);
    },
    [onSessionMissing, sessionId]
  );

  useImperativeHandle(
    ref,
    () => ({
      focusTerminal: () => terminalRef.current?.focus?.(),
      findNext: () => {
        scheduleSearch("next");
      },
      findPrevious: () => {
        scheduleSearch("previous");
      },
      clearSearch: () => {
        clearSearchResults();
      },
      copySelection: () => {
        const selection = terminalRef.current?.getSelection();
        if (!selection) {
          return;
        }
        void navigator.clipboard.writeText(selection).catch(() => undefined);
      },
      pasteClipboard: () => {
        void navigator.clipboard
          .readText()
          .then((text) => {
            if (!text) {
              return;
            }
            return appWebSocketClient.sendTerminalWrite(sessionId, text);
          })
          .catch(() => undefined);
      },
      applyHistoryCommand: (command: string, submit = false) => {
        const payload = submit ? `${command.replace(/\r?\n$/, "")}\n` : command;
        if (!payload) {
          return;
        }
        if (submit) {
          onCommandSubmit?.(command);
        }
        void appWebSocketClient.sendTerminalWrite(sessionId, payload).catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          if (message.includes("Session not found")) {
            handleMissingSession(message);
          }
        });
      },
    }),
    [clearSearchResults, handleMissingSession, onCommandSubmit, scheduleSearch, sessionId]
  );

  useEffect(() => {
    setConnectionStatus(mapInitialStatus(initialStatus));
  }, [initialStatus]);

  useEffect(() => {
    connectionStatusRef.current = connectionStatus;
  }, [connectionStatus]);

  const finalizeBootstrap = useCallback(() => {
    finalizeTerminalBootstrap({
      sessionId,
      terminalRef,
      hasPromptKickRef,
      hasBootstrappedRef,
      bootstrapOutputRef,
      suppressBootstrapOutputRef,
    });
  }, [sessionId]);

  useEffect(() => {
    hasConnectedMessageRef.current = false;
    hasPromptKickRef.current = false;
    hasBootstrappedRef.current = false;
    suppressBootstrapOutputRef.current = !initializedShellSessions.has(sessionId);
    bootstrapOutputRef.current = "";
    lastShellEventSeqRef.current = 0;
    commandBufferRef.current = "";
    escapeSequenceRef.current = false;
    pendingWorkingDirectorySyncRef.current = null;
    shellOutputBufferRef.current = "";
    missingSessionHandledRef.current = false;
    searchAddonRef.current?.clearDecorations();
  }, [sessionId, fontSize, lineHeight, letterSpacing, renderFontFamily, terminalTheme]);

  useEffect(() => {
    if (!initialWorkingDirectory) return;
    workingDirectoryRef.current = normalizeRemotePath(initialWorkingDirectory);
  }, [initialWorkingDirectory]);

  useEffect(() => {
    if (!homeDirectory) return;
    homeDirectoryRef.current = normalizeRemotePath(homeDirectory);
  }, [homeDirectory]);

  useEffect(() => {
    if (!containerRef.current) return;

    let disposed = false;
    let terminalInstance: XtermLike | null = null;
    let readyFrame = 0;
    let readyFrameAfterPaint = 0;

    void (async () => {
      const [{ Terminal }, { FitAddon }, webLinksModule, searchModule] = await Promise.all([
        import("xterm"),
        import("@xterm/addon-fit"),
        shouldLoadWebLinksAddon ? import("@xterm/addon-web-links") : Promise.resolve(null),
        shouldLoadSearchAddon ? import("@xterm/addon-search") : Promise.resolve(null),
      ]);

      if (disposed || !containerRef.current) return;

      const terminal = new Terminal({
        allowProposedApi: true,
        allowTransparency: !resolvedTerminalConfig.lowPerfMode,
        convertEol: false,
        cursorBlink: true,
        cursorInactiveStyle: "outline",
        cursorStyle: "block",
        drawBoldTextInBrightColors: true,
        fontFamily: renderFontFamily,
        fontSize,
        lineHeight,
        letterSpacing,
        scrollSensitivity: 5,
        theme: terminalTheme,
      });
      const fitAddon = new FitAddon();
      const webLinksAddon = shouldLoadWebLinksAddon && webLinksModule ? new webLinksModule.WebLinksAddon() : null;
      const searchAddon = shouldLoadSearchAddon && searchModule
        ? new searchModule.SearchAddon({ highlightLimit: 200 })
        : null;

      terminal.loadAddon(fitAddon);
      if (webLinksAddon) {
        terminal.loadAddon(webLinksAddon);
      }
      if (searchAddon) {
        terminal.loadAddon(searchAddon);
      }
      terminal.open(containerRef.current);
      terminal.options.overviewRulerWidth = 0;
      terminal.options.rightClickSelectsWord = false;
      terminal.options.scrollback = TERMINAL_SCROLLBACK_LINES;
      terminal.options.tabStopWidth = 2;
      terminal.options.windowsMode = navigator.userAgent.includes("Windows");

      terminalInstance = terminal;
      terminalRef.current = terminal;
      fitAddonRef.current = fitAddon;
      searchAddonRef.current = searchAddon;

      readyFrame = window.requestAnimationFrame(() => {
        readyFrameAfterPaint = window.requestAnimationFrame(() => {
          if (disposed || terminalRef.current !== terminal || fitAddonRef.current !== fitAddon) {
            return;
          }
          fitAddon.fit();
          terminal.focus();
          setTerminalEpoch((value) => value + 1);
        });
      });
    })();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(readyFrame);
      window.cancelAnimationFrame(readyFrameAfterPaint);
      terminalInstance?.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
      searchAddonRef.current = null;
    };
  }, [
    TERMINAL_SCROLLBACK_LINES,
    fontSize,
    letterSpacing,
    lineHeight,
    renderFontFamily,
    resolvedTerminalConfig.lowPerfMode,
    sessionId,
    shouldLoadSearchAddon,
    shouldLoadWebLinksAddon,
    terminalTheme,
  ]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;

    terminal.options.fontFamily = renderFontFamily;
    terminal.options.fontSize = fontSize;
    terminal.options.lineHeight = lineHeight;
    terminal.options.letterSpacing = letterSpacing;
    terminal.options.cursorBlink = true;
    terminal.options.cursorInactiveStyle = "outline";
    terminal.options.cursorStyle = "block";
    terminal.options.scrollSensitivity = terminalConfig.terminalMouseWheelSpeed;
    terminal.options.scrollback = TERMINAL_SCROLLBACK_LINES;
    terminal.options.theme = terminalTheme;
    fitAddonRef.current?.fit();
  }, [TERMINAL_SCROLLBACK_LINES, terminalConfig.terminalMouseWheelSpeed, renderFontFamily, fontSize, lineHeight, letterSpacing, terminalTheme, resolvedTerminalConfig.lowPerfMode]);

  useEffect(() => {
    const host = containerRef.current;
    const terminal = terminalRef.current;
    if (!host || !terminal) return;

    const focusTerminal = () => {
      window.requestAnimationFrame(() => {
        terminal.focus?.();
      });
    };

    host.addEventListener("mousedown", focusTerminal);
    host.addEventListener("click", focusTerminal);

    const handleWheel = (event: WheelEvent) => {
      if (!terminal.scrollLines) {
        return;
      }

      const dominantDelta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (!dominantDelta) {
        return;
      }

      const direction = dominantDelta > 0 ? 1 : -1;
      const lineStep = Math.max(
        1,
        Math.round(Math.abs(dominantDelta) / (event.deltaMode === 1 ? 1 : 40)),
      );

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      terminal.scrollLines(direction * lineStep);
    };

    host.addEventListener("wheel", handleWheel, {
      capture: true,
      passive: false,
    });

    return () => {
      host.removeEventListener("mousedown", focusTerminal);
      host.removeEventListener("click", focusTerminal);
      host.removeEventListener("wheel", handleWheel, true);
    };
  }, [terminalEpoch]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal || !terminalConfig.terminalCopyOnSelect) return;

    const selectionDisposable = terminal.onSelectionChange(() => {
      const selection = terminal.getSelection();
      if (!selection) return;
      void navigator.clipboard.writeText(selection).catch(() => undefined);
    });

    return () => selectionDisposable.dispose();
  }, [terminalConfig.terminalCopyOnSelect, terminalEpoch]);

  useTerminalInputSync({
    terminalRef,
    connectionStatusRef,
    commandBufferRef,
    escapeSequenceRef,
    workingDirectoryRef,
    homeDirectoryRef,
    pendingWorkingDirectorySyncRef,
    handleMissingSession,
    onCdCommand,
    onPwdCommand,
    onCommandSubmit,
    sessionId,
    terminalEpoch,
  });

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;

    let cancelled = false;

    if (suppressBootstrapOutputRef.current && shouldBootstrapTerminal(initialStatus)) {
      const timer = window.setTimeout(() => {
        if (!cancelled) {
          finalizeBootstrap();
        }
      }, 100);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [finalizeBootstrap, initialStatus, sessionId, terminalEpoch]);

  useEffect(() => {
    if (!shouldBootstrapTerminal(initialStatus) || !suppressBootstrapOutputRef.current) return;
    if (!terminalRef.current) return;

    const timer = window.setTimeout(finalizeBootstrap, 180);
    return () => window.clearTimeout(timer);
  }, [finalizeBootstrap, initialStatus, terminalEpoch]);

  useEffect(() => {
    const terminal = terminalRef.current;
    const fitAddon = fitAddonRef.current;
    const host = containerRef.current;
    if (!terminal || !fitAddon || !host) return;

    let disposed = false;
    let rafId = 0;
    const syncSize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (disposed) return;
        if (terminalRef.current !== terminal || fitAddonRef.current !== fitAddon) return;
        if (!host.isConnected) return;
        fitAddon.fit();
        void appWebSocketClient
          .sendTerminalResize(sessionId, terminal.rows, terminal.cols)
          .catch(() => undefined);
      });
    };

    syncSize();

    const observer = new ResizeObserver(syncSize);
    observer.observe(host);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [sessionId, fontSize, renderFontFamily, lineHeight, terminalEpoch]);

  useEffect(() => {
    const terminal = terminalRef.current;
    const fitAddon = fitAddonRef.current;
    if (!terminal || !fitAddon) return;

    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        fitAddon.fit();
        void appWebSocketClient
          .sendTerminalResize(sessionId, terminal.rows, terminal.cols)
          .catch(() => undefined);
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [layoutVersion, sessionId, terminalEpoch]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const handleContextMenu = (event: MouseEvent) => {
      if (!terminalConfig.terminalRightClickPaste) return;
      event.preventDefault();
      void navigator.clipboard
        .readText()
        .then((text) => appWebSocketClient.sendTerminalWrite(sessionId, text));
    };

    host.addEventListener("contextmenu", handleContextMenu);

    return () => {
      host.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [terminalConfig.terminalRightClickPaste, sessionId, terminalEpoch]);

  useTerminalShellSync({
    sessionId,
    terminalEpoch,
    finalizeBootstrap,
    handleMissingSession,
    terminalRef,
    hasConnectedMessageRef,
    suppressBootstrapOutputRef,
    lastShellEventSeqRef,
    connectionTimeoutRef,
    connectionStatusRef,
    workingDirectoryRef,
    homeDirectoryRef,
    pendingWorkingDirectorySyncRef,
    shellOutputBufferRef,
    onCdCommand,
    onPwdCommand,
    setConnectionStatus,
  });

  return (
    <>
      <div className={frame.wrapper}>
        <div className={frame.shell}>
          {(connectionStatus === "connecting" || connectionStatus === "reconnecting" || connectionStatus === "degraded" || connectionStatus === "error") && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div
                className={cn(
                  "flex items-center gap-2 rounded-none border px-3 py-2 text-xs text-[color:var(--theme-text-primary)] shadow-[var(--ws-card-soft-shadow)]",
                  terminalConfig.lowPerfMode ? "" : "backdrop-blur-xl",
                  statusStyle.badge,
                )}
                style={{ background: "color-mix(in srgb, var(--ws-panel-bg-strong) 94%, transparent)" }}
              >
                {connectionStatus === "connecting" || connectionStatus === "reconnecting" || connectionStatus === "degraded" ? (
                  <LoaderCircle className={cn("h-4 w-4 animate-spin", statusStyle.icon)} />
                ) : (
                  <AlertTriangle className={cn("h-4 w-4", statusStyle.icon)} />
                )}
                <span>
                  {connectionStatus === "connecting"
                    ? t("workspace.shellOpening")
                    : connectionStatus === "reconnecting"
                      ? t("workspace.shellReconnecting")
                      : connectionStatus === "degraded"
                        ? t("workspace.shellDegraded")
                        : t("workspace.shellError")}
                </span>
              </div>
            </div>
          )}

          <div className={frame.body}>
            {terminalConfig.lowPerfMode ? null : (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(circle at top, color-mix(in srgb, var(--theme-text-primary) 6%, transparent), transparent 24%), linear-gradient(180deg, color-mix(in srgb, var(--theme-text-primary) 2%, transparent), transparent 26%)",
                }}
              />
            )}
            {terminalConfig.lowPerfMode ? null : (
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.028] mix-blend-soft-light"
                style={{
                  backgroundImage:
                    "radial-gradient(color-mix(in srgb, var(--theme-text-primary) 78%, transparent) 0.55px, transparent 0.55px)",
                  backgroundSize: "8px 8px",
                }}
              />
            )}
            {terminalConfig.lowPerfMode ? null : (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[color:color-mix(in_srgb,var(--theme-text-primary)_12%,transparent)]" />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                  style={{ background: "linear-gradient(180deg, transparent, color-mix(in srgb, var(--theme-shadow-color) 10%, transparent))" }}
                />
              </>
            )}
            <div ref={containerRef} className={frame.host} tabIndex={0} />
          </div>
        </div>
      </div>

      <TerminalViewGlobalStyles lineHeight={lineHeight} />
    </>
  );
});
