"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG } from "@models/config";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { cn } from "@utils/cn";
import { useShallow } from "zustand/react/shallow";
import {
  getTerminalFrameClasses,
  getTerminalSearchDecorations,
  getTerminalStatusStyles,
  getTerminalThemeOverrides,
  getTerminalTypography,
} from "./terminal-appearance";
import { TerminalViewGlobalStyles } from "./terminal-view-global-styles";
import type {
  ConnectionStatus,
  FitAddonLike,
  SearchAddonLike,
  TerminalHandle,
  TerminalViewProps,
  XtermLike,
} from "./terminal-view-types";
import {
  extractPromptTail,
  initializedShellSessions,
  mapInitialStatus,
  matchesShortcut,
  normalizeRemotePath,
  resolveWorkingDirectoryFromCommand,
  shouldBootstrapTerminal,
  terminalSessionsPendingHistoryReplay,
} from "./terminal-view-utils";
import { useTerminalShellSync } from "./use-terminal-shell-sync";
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
  onNewTerminal,
  onSplitTerminal,
  initialWorkingDirectory,
  homeDirectory,
  onCdCommand,
  onSessionMissing,
}: TerminalViewProps, ref) {
  const TERMINAL_SCROLLBACK_LINES = 5000;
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
  const workingDirectoryRef = useRef(initialWorkingDirectory ? normalizeRemotePath(initialWorkingDirectory) : "/");
  const homeDirectoryRef = useRef(homeDirectory ? normalizeRemotePath(homeDirectory) : workingDirectoryRef.current);
  const connectionTimeoutRef = useRef<number | null>(null); // Track connection timeout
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
      terminalHotkeyNewTab: state.config.terminalHotkeyNewTab,
      terminalHotkeySplit: state.config.terminalHotkeySplit,
      terminalHotkeyClear: state.config.terminalHotkeyClear,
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

  const terminalTheme = useMemo(() => getTerminalThemeOverrides(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const { fontSize, lineHeight, renderFontFamily, letterSpacing } = useMemo(() => getTerminalTypography(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const frame = useMemo(
    () => getTerminalFrameClasses(resolvedTerminalConfig.lowPerfMode),
    [resolvedTerminalConfig.lowPerfMode],
  );
  const statusStyle = useMemo(() => getTerminalStatusStyles(connectionStatus), [connectionStatus]);
  const searchOptions = useMemo(() => ({ decorations: getTerminalSearchDecorations(terminalConfig.theme) }), [terminalConfig.theme]);
  const searchRetryTimerRef = useRef<number | null>(null);

  const clearSearchResults = useMemo(
    () => () => {
      searchAddonRef.current?.clearDecorations();
      onSearchResultsChange?.({ activeMatchIndex: 0, matchCount: 0 });
    },
    [onSearchResultsChange]
  );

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

  const runSearch = useMemo(
    () =>
      (direction: "next" | "previous", incremental = false) => {
        const addon = searchAddonRef.current;
        const query = searchQuery?.trim() ?? "";
        if (!addon || !searchOpen || !query) {
          clearSearchResults();
          return false;
        }

        const options = { ...searchOptions, incremental };
        try {
          return direction === "previous"
            ? addon.findPrevious(query, options)
            : addon.findNext(query, options);
        } catch {
          clearSearchResults();
          return false;
        }
      },
    [clearSearchResults, searchOpen, searchOptions, searchQuery]
  );

  const scheduleSearch = useCallback(
    (direction: "next" | "previous", incremental = false) => {
      if (searchRetryTimerRef.current) {
        window.clearTimeout(searchRetryTimerRef.current);
        searchRetryTimerRef.current = null;
      }

      const attempt = () => runSearch(direction, incremental);
      const tryAfterPaint = () => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (attempt()) {
              return;
            }
            searchRetryTimerRef.current = window.setTimeout(() => {
              attempt();
              searchRetryTimerRef.current = null;
            }, 80);
          });
        });
      };

      tryAfterPaint();
    },
    [runSearch],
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

  const finalizeBootstrap = useMemo(
    () => () => {
      const terminal = terminalRef.current;
      if (!terminal || hasPromptKickRef.current || hasBootstrappedRef.current) {
        return;
      }

      hasPromptKickRef.current = true;
      hasBootstrappedRef.current = true;

      terminal.focus?.();

      window.setTimeout(() => {
        const snapshot = bootstrapOutputRef.current;
        const promptTail = extractPromptTail(snapshot);
        let bootstrapBody = snapshot;
        if (promptTail && snapshot.endsWith(promptTail)) {
          bootstrapBody = snapshot.slice(0, snapshot.length - promptTail.length);
        }

        const output = bootstrapBody.trim();
        if (output) {
          terminal.write(`${output}\r\n`);
        }

        suppressBootstrapOutputRef.current = false;
        initializedShellSessions.add(sessionId);
        bootstrapOutputRef.current = "";
        if (promptTail.trim()) {
          terminal.write(promptTail);
        }
      }, 260);
    },
    [sessionId]
  );

  useEffect(() => {
    setConnectionStatus(mapInitialStatus(initialStatus));
  }, [initialStatus]);

  useEffect(() => {
    connectionStatusRef.current = connectionStatus;
  }, [connectionStatus]);

  useEffect(() => {
    hasConnectedMessageRef.current = false;
    hasPromptKickRef.current = false;
    hasBootstrappedRef.current = false;
    suppressBootstrapOutputRef.current = !initializedShellSessions.has(sessionId);
    bootstrapOutputRef.current = "";
    lastShellEventSeqRef.current = 0;
    commandBufferRef.current = "";
    escapeSequenceRef.current = false;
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
    return () => {
      terminalSessionsPendingHistoryReplay.add(sessionId);
    };
  }, [sessionId]);

  useEffect(() => {
    if (!containerRef.current) return;

    let disposed = false;
    let terminalInstance: XtermLike | null = null;
    let readyFrame = 0;
    let readyFrameAfterPaint = 0;

    void (async () => {
      const [{ Terminal }, { FitAddon }, { WebLinksAddon }, { SearchAddon }] = await Promise.all([
        import("xterm"),
        import("@xterm/addon-fit"),
        import("@xterm/addon-web-links"),
        import("@xterm/addon-search"),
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
      const webLinksAddon = new WebLinksAddon();
      const searchAddon = new SearchAddon({
        highlightLimit: resolvedTerminalConfig.lowPerfMode ? 100 : 200,
      });

      terminal.loadAddon(fitAddon);
      terminal.loadAddon(webLinksAddon);
      terminal.loadAddon(searchAddon);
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
  }, [sessionId, fontSize, lineHeight, letterSpacing, renderFontFamily, terminalTheme, resolvedTerminalConfig.lowPerfMode]);

  useEffect(() => {
    const addon = searchAddonRef.current;
    if (!addon) return;

    const disposable = addon.onDidChangeResults(({ resultIndex, resultCount }) => {
      onSearchResultsChange?.({
        activeMatchIndex: resultCount === 0 || resultIndex < 0 ? 0 : resultIndex + 1,
        matchCount: resultCount,
      });
    });

    return () => disposable.dispose();
  }, [onSearchResultsChange, terminalEpoch]);

  useEffect(() => {
    if (!searchOpen || !(searchQuery?.trim())) {
      clearSearchResults();
      return;
    }

    const timer = window.setTimeout(() => {
      scheduleSearch("next", true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [clearSearchResults, scheduleSearch, searchOpen, searchQuery, terminalEpoch]);

  useEffect(() => {
    return () => {
      if (searchRetryTimerRef.current) {
        window.clearTimeout(searchRetryTimerRef.current);
        searchRetryTimerRef.current = null;
      }
    };
  }, []);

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
  }, [terminalConfig.terminalMouseWheelSpeed, renderFontFamily, fontSize, lineHeight, letterSpacing, terminalTheme, resolvedTerminalConfig.lowPerfMode]);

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

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;

    const trackWorkingDirectoryInput = (data: string) => {
      for (const char of data) {
        if (escapeSequenceRef.current) {
          if (char >= "@" && char <= "~") {
            escapeSequenceRef.current = false;
          }
          continue;
        }

        if (char === "\u001b") {
          escapeSequenceRef.current = true;
          continue;
        }

        if (char === "\r" || char === "\n") {
          const command = commandBufferRef.current.trim();
          commandBufferRef.current = "";
          if (!command) continue;
          const nextPath = resolveWorkingDirectoryFromCommand(
            command,
            workingDirectoryRef.current,
            homeDirectoryRef.current || workingDirectoryRef.current
          );
          const firstSegment = command.split(/&&|\|\||;|\|/)[0]?.trim() ?? "";
          if (/^cd(?:\s+.*)?$/.test(firstSegment)) {
            onCdCommand?.(nextPath);
          }
          onCommandSubmit?.(command);
          continue;
        }

        if (char === "\u007f" || char === "\b") {
          commandBufferRef.current = commandBufferRef.current.slice(0, -1);
          continue;
        }

        if (char === "\u0015") {
          commandBufferRef.current = "";
          continue;
        }

        if (char < " ") {
          continue;
        }

        commandBufferRef.current += char;
      }
    };

    const inputDisposable = terminal.onData((data: string) => {
      if (connectionStatusRef.current !== "connected") {
        return;
      }
      if (!data) {
        return;
      }

      trackWorkingDirectoryInput(data);

      void appWebSocketClient.sendTerminalWrite(sessionId, data).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("Session not found")) {
          handleMissingSession(message);
          return;
        }
        console.error("Terminal write error:", message);
      });
    });

    return () => inputDisposable.dispose();
  }, [handleMissingSession, onCdCommand, onCommandSubmit, sessionId, terminalEpoch]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;

    let cancelled = false;

    // Welcome output now arrives through live shell events, so bootstrap can wait for the first stream data.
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
    const terminal = terminalRef.current;
    if (!host || !terminal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "c") {
        const selection = terminal.getSelection();
        if (!selection) return;
        event.preventDefault();
        void navigator.clipboard.writeText(selection).catch(() => undefined);
      }

      if (matchesShortcut(event, terminalConfig.terminalHotkeyNewTab) && onNewTerminal) {
        event.preventDefault();
        onNewTerminal();
        return;
      }

      if (matchesShortcut(event, terminalConfig.terminalHotkeySplit) && onSplitTerminal) {
        event.preventDefault();
        onSplitTerminal();
        return;
      }

      if (matchesShortcut(event, terminalConfig.terminalHotkeyClear)) {
        event.preventDefault();
        terminal.clear();
        return;
      }

      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        void navigator.clipboard
          .readText()
          .then((text) => appWebSocketClient.sendTerminalWrite(sessionId, text));
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (!terminalConfig.terminalRightClickPaste) return;
      event.preventDefault();
      void navigator.clipboard
        .readText()
        .then((text) => appWebSocketClient.sendTerminalWrite(sessionId, text));
    };

    host.addEventListener("keydown", handleKeyDown);
    host.addEventListener("contextmenu", handleContextMenu);

    return () => {
      host.removeEventListener("keydown", handleKeyDown);
      host.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [terminalConfig.terminalHotkeyClear, terminalConfig.terminalHotkeyNewTab, terminalConfig.terminalHotkeySplit, terminalConfig.terminalRightClickPaste, onNewTerminal, onSplitTerminal, sessionId, terminalEpoch]);

  useTerminalShellSync({
    sessionId,
    terminalEpoch,
    searchOpen,
    searchQuery,
    finalizeBootstrap,
    handleMissingSession,
    runSearch,
    terminalRef,
    hasConnectedMessageRef,
    suppressBootstrapOutputRef,
    lastShellEventSeqRef,
    connectionTimeoutRef,
    connectionStatusRef,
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
                statusStyle.badge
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
                  ? "Opening shell session..."
                  : connectionStatus === "reconnecting"
                    ? "Reconnecting shell session..."
                    : connectionStatus === "degraded"
                      ? "Connection health degraded..."
                  : "Shell session encountered an error."}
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

