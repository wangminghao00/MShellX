"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle } from "lucide-react";
import { useConfigStore } from "@stores/config/use-config-store";
import { DEFAULT_CONFIG } from "@models/config";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { cn } from "@utils/cn";
import { normalizeRemotePath } from "@utils/workspace-path";
import { useI18n } from "@hooks/app/use-i18n";
import { useDocumentVisibility } from "@hooks/app/use-document-visibility";
import { useShallow } from "zustand/react/shallow";
import {
  getTerminalChromePalette,
  getTerminalFrameClasses,
  getTerminalFrameStyles,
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
  resolveTerminalWheelLineDelta,
  shouldBootstrapTerminal,
} from "./terminal-view-utils";
import { finalizeTerminalBootstrap } from "./terminal-bootstrap";
import { useTerminalShellSync } from "./use-terminal-shell-sync";
import { useTerminalSearchControls } from "./use-terminal-search-controls";
import { useTerminalInputSync } from "./use-terminal-input-sync";
import { useTerminalBackgroundImageUrl } from "./use-terminal-background-image-url";
import "xterm/css/xterm.css";

export type { TerminalHandle } from "./terminal-view-types";

const LINK_DETECTION_PATTERN = /(https?:\/\/|www\.)/i;
const WINDOWS_PIPE_FALLBACK_CHARS = new Set(["ø", "Ø", "¦", "｜"]);
const WINDOWS_PIPE_INTENT_TTL_MS = 1200;

export const TerminalView = forwardRef<TerminalHandle, TerminalViewProps>(function TerminalView({
  sessionId,
  initialStatus,
  layoutVersion,
  visible = true,
  evictionPolicy = "disposeWhenHidden",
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
  const searchAddonLoadPromiseRef = useRef<Promise<SearchAddonLike | null> | null>(null);
  const webLinksAddonRef = useRef<{ dispose?: () => void } | null>(null);
  const webLinksAddonLoadPromiseRef = useRef<Promise<boolean> | null>(null);
  const linkDetectionBufferRef = useRef("");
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
  const windowsPipeIntentRef = useRef({ count: 0, lastAt: 0 });
  const [terminalEpoch, setTerminalEpoch] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(mapInitialStatus(initialStatus));
  const connectionStatusRef = useRef<ConnectionStatus>(mapInitialStatus(initialStatus));
  const isDocumentVisible = useDocumentVisibility();
  const isTerminalVisible = visible && isDocumentVisible;
  const terminalConfig = useConfigStore(
    useShallow((state) => ({
      terminalMouseWheelSpeed: state.config.terminalMouseWheelSpeed,
      terminalCopyOnSelect: state.config.terminalCopyOnSelect,
      terminalRightClickPaste: state.config.terminalRightClickPaste,
      terminalFontFamily: state.config.terminalFontFamily,
      terminalFontSize: state.config.terminalFontSize,
      terminalForegroundColor: state.config.terminalForegroundColor,
      terminalBackgroundMode: state.config.terminalBackgroundMode,
      terminalBackgroundPreset: state.config.terminalBackgroundPreset,
      terminalBackgroundImagePath: state.config.terminalBackgroundImagePath,
      lowPerfMode: state.config.lowPerfMode,
    })),
  );
  const resolvedTerminalConfig = useMemo(
    () => ({ ...DEFAULT_CONFIG, ...terminalConfig }),
    [terminalConfig],
  );
  const activeScrollbackLines = resolvedTerminalConfig.lowPerfMode ? 800 : 2000;
  const TERMINAL_SCROLLBACK_LINES = isTerminalVisible ? activeScrollbackLines : 500;
  const shouldLoadSearchAddon =
    Boolean(searchOpen) || Boolean(searchQuery?.trim().length);
  const shouldLoadWebLinksAddon = !resolvedTerminalConfig.lowPerfMode;
  const customBackgroundUrl = useTerminalBackgroundImageUrl({
    mode: resolvedTerminalConfig.terminalBackgroundMode,
    imagePath: resolvedTerminalConfig.terminalBackgroundImagePath,
  });

  const terminalTheme = useMemo(() => getTerminalThemeOverrides(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const { fontSize, lineHeight, renderFontFamily, letterSpacing } = useMemo(() => getTerminalTypography(resolvedTerminalConfig), [resolvedTerminalConfig]);
  const chromePalette = useMemo(
    () => getTerminalChromePalette(resolvedTerminalConfig),
    [resolvedTerminalConfig],
  );
  const frame = useMemo(
    () => getTerminalFrameClasses(resolvedTerminalConfig.lowPerfMode),
    [resolvedTerminalConfig.lowPerfMode],
  );
  const frameStyle = useMemo(
    () => getTerminalFrameStyles(resolvedTerminalConfig, customBackgroundUrl),
    [customBackgroundUrl, resolvedTerminalConfig],
  );
  const statusStyle = useMemo(() => getTerminalStatusStyles(connectionStatus), [connectionStatus]);
  const ensureSearchAddonLoaded = useCallback(async () => {
    const existingAddon = searchAddonRef.current;
    if (existingAddon) {
      return true;
    }

    const terminal = terminalRef.current;
    if (!terminal) {
      return false;
    }

    if (searchAddonLoadPromiseRef.current) {
      const loadingAddon = await searchAddonLoadPromiseRef.current;
      return Boolean(loadingAddon);
    }

    const loadingPromise = (async () => {
      try {
        const searchModule = await import("@xterm/addon-search");
        if (terminalRef.current !== terminal) {
          return null;
        }
        const addon = new searchModule.SearchAddon({ highlightLimit: 200 });
        terminal.loadAddon(addon);
        searchAddonRef.current = addon;
        setTerminalEpoch((value) => value + 1);
        return addon;
      } catch {
        return null;
      } finally {
        searchAddonLoadPromiseRef.current = null;
      }
    })();

    searchAddonLoadPromiseRef.current = loadingPromise;
    const loadedAddon = await loadingPromise;
    return Boolean(loadedAddon);
  }, []);

  const ensureWebLinksAddonLoaded = useCallback(async () => {
    if (!shouldLoadWebLinksAddon) {
      return false;
    }

    if (webLinksAddonRef.current) {
      return true;
    }

    const terminal = terminalRef.current;
    if (!terminal) {
      return false;
    }

    if (webLinksAddonLoadPromiseRef.current) {
      return webLinksAddonLoadPromiseRef.current;
    }

    const loadingPromise = (async () => {
      try {
        const webLinksModule = await import("@xterm/addon-web-links");
        if (terminalRef.current !== terminal) {
          return false;
        }
        const addon = new webLinksModule.WebLinksAddon();
        terminal.loadAddon(addon);
        webLinksAddonRef.current = addon;
        setTerminalEpoch((value) => value + 1);
        return true;
      } catch {
        return false;
      } finally {
        webLinksAddonLoadPromiseRef.current = null;
      }
    })();

    webLinksAddonLoadPromiseRef.current = loadingPromise;
    return loadingPromise;
  }, [shouldLoadWebLinksAddon]);

  const { clearSearchResults, scheduleSearch } = useTerminalSearchControls({
    searchAddonRef,
    searchOpen: searchOpen ?? false,
    searchQuery,
    terminalBackgroundPreset: resolvedTerminalConfig.terminalBackgroundPreset,
    shouldLoadSearchAddon,
    ensureSearchAddonLoaded,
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

  const normalizeTerminalInput = useCallback((data: string) => {
    if (!data || typeof navigator === "undefined" || !navigator.userAgent.includes("Windows")) {
      return data;
    }
    const intent = windowsPipeIntentRef.current;
    if (intent.count <= 0) {
      return data;
    }
    if (Date.now() - intent.lastAt > WINDOWS_PIPE_INTENT_TTL_MS) {
      intent.count = 0;
      return data;
    }
    if (data.length === 1 && data === "|") {
      intent.count = Math.max(0, intent.count - 1);
      return data;
    }
    if (data.length !== 1 || !WINDOWS_PIPE_FALLBACK_CHARS.has(data)) {
      return data;
    }
    intent.count = Math.max(0, intent.count - 1);
    return "|";
  }, []);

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
    linkDetectionBufferRef.current = "";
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
    if (!visible && evictionPolicy === "disposeWhenHidden") return;

    let disposed = false;
    let terminalInstance: XtermLike | null = null;
    let readyFrame = 0;
    let readyFrameAfterPaint = 0;

    void (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import("xterm"),
        import("@xterm/addon-fit"),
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

      terminal.loadAddon(fitAddon);
      terminal.open(containerRef.current);
      terminal.options.overviewRulerWidth = 0;
      terminal.options.rightClickSelectsWord = false;
      terminal.options.scrollback = TERMINAL_SCROLLBACK_LINES;
      terminal.options.tabStopWidth = 2;
      terminal.options.windowsMode = navigator.userAgent.includes("Windows");
      terminal.attachCustomKeyEventHandler?.((event: KeyboardEvent) => {
        if (!navigator.userAgent.includes("Windows") || event.type !== "keydown" || event.isComposing) {
          return true;
        }
        const isPipeKey = event.code === "Backslash" || event.code === "IntlBackslash";
        if (!isPipeKey) {
          return true;
        }
        const hasAltGraphIntent =
          typeof event.getModifierState === "function" && event.getModifierState("AltGraph");
        const hasShiftIntent =
          event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
        if (!hasAltGraphIntent && !hasShiftIntent) {
          return true;
        }
        windowsPipeIntentRef.current = {
          count: windowsPipeIntentRef.current.count + 1,
          lastAt: Date.now(),
        };
        return true;
      });

      terminalInstance = terminal;
      terminalRef.current = terminal;
      fitAddonRef.current = fitAddon;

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
      searchAddonLoadPromiseRef.current = null;
      webLinksAddonRef.current = null;
      webLinksAddonLoadPromiseRef.current = null;
    };
  }, [
    TERMINAL_SCROLLBACK_LINES,
    evictionPolicy,
    fontSize,
    letterSpacing,
    lineHeight,
    renderFontFamily,
    resolvedTerminalConfig.lowPerfMode,
    sessionId,
    terminalTheme,
    visible,
  ]);

  useEffect(() => {
    if (!shouldLoadSearchAddon) {
      return;
    }
    void ensureSearchAddonLoaded();
  }, [ensureSearchAddonLoaded, shouldLoadSearchAddon, terminalEpoch]);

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

      const lineDelta = resolveTerminalWheelLineDelta(
        event,
        terminalConfig.terminalMouseWheelSpeed,
      );
      if (!lineDelta) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      terminal.scrollLines(lineDelta);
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
  }, [terminalConfig.terminalMouseWheelSpeed, terminalEpoch]);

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
    normalizeInputData: normalizeTerminalInput,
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

  const handleTerminalOutput = useCallback(
    (chunk: string) => {
      if (!shouldLoadWebLinksAddon || webLinksAddonRef.current) {
        return;
      }
      const sample = `${linkDetectionBufferRef.current}${chunk}`.slice(-256);
      linkDetectionBufferRef.current = sample;
      if (!LINK_DETECTION_PATTERN.test(sample)) {
        return;
      }
      linkDetectionBufferRef.current = "";
      void ensureWebLinksAddonLoaded();
    },
    [ensureWebLinksAddonLoaded, shouldLoadWebLinksAddon],
  );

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
    onOutput: handleTerminalOutput,
    setConnectionStatus,
  });

  return (
    <>
      <div className={frame.wrapper}>
        <div className={frame.shell} style={frameStyle.shell}>
          {(connectionStatus === "connecting" || connectionStatus === "reconnecting" || connectionStatus === "degraded" || connectionStatus === "error") && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
              <div
                className={cn(
                  "flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs shadow-[0_10px_26px_rgba(3,8,16,0.42)]",
                  terminalConfig.lowPerfMode ? "" : "backdrop-blur-xl",
                  statusStyle.badge,
                )}
                style={frameStyle.statusBadge}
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

          <div className={frame.body} style={frameStyle.body}>
            {terminalConfig.lowPerfMode ? null : (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: frameStyle.overlayRadial,
                }}
              />
            )}
            {terminalConfig.lowPerfMode ? null : (
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.028] mix-blend-soft-light"
                style={{
                  backgroundImage: frameStyle.overlayNoise,
                  backgroundSize: "8px 8px",
                }}
              />
            )}
            {terminalConfig.lowPerfMode ? null : (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: frameStyle.topLine }} />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                  style={{ background: frameStyle.bottomShade }}
                />
              </>
            )}
            <div ref={containerRef} className={frame.host} tabIndex={0} />
          </div>
        </div>
      </div>

      <TerminalViewGlobalStyles lineHeight={lineHeight} chromePalette={chromePalette} />
    </>
  );
});
