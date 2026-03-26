"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, LayoutPanelLeft } from "lucide-react";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import { getDesktopRealtimeConfig } from "@services/api/desktop-realtime";
import type { DesktopCursorShapeRecordV2 } from "@services/desktop/desktop-gl-renderer";
import {
  VncRendererInitializationError,
  type VncRendererBackendPreference,
  VncStandaloneRenderer,
  VncStandaloneRenderCoordinator,
} from "@services/desktop/vnc-renderer";
import {
  getDesktopSessionSnapshot,
  resizeDesktopSession,
  type DesktopPerformanceProfile,
  type DesktopSessionDescriptor,
  type DesktopSessionSnapshot,
  type DesktopViewerControlEventV2,
} from "@services/api/desktop-sessions";
import { DesktopWebSocketClient } from "@services/client/desktop-websocket-client";
import {
  ensureApiSuccess,
  ensureApiValue,
} from "@services/client/tauri-client";
import { useConfigStore } from "@stores/config/use-config-store";
import { useI18n } from "@hooks/app/use-i18n";
import { DesktopSessionSidebar } from "./desktop-session-sidebar";
import {
  SPECIAL_KEYS,
  drawDesktopCursorShape,
  getDesktopSessionText,
  mergeDesktopSnapshotFields,
  resolveDesktopCanvasStyle,
  syncDesktopCursorOverlay,
  syncDesktopSnapshot,
  syncDesktopViewerStats,
  type BandwidthMode,
  type ScaleMode,
  type ViewerCursorState,
  type ViewerStats,
} from "./desktop-session-helpers";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";
import { sendDesktopKeyCombo } from "./desktop-session-pointer";
import { DesktopSessionSurface } from "./desktop-session-surface";
import { DesktopSessionToolbar } from "./desktop-session-toolbar";
import { useDesktopSessionActions } from "./use-desktop-session-actions";

type DesktopSessionViewProps = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  viewerConfig?: DesktopSessionDescriptor["viewer"] | null;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
};

const SOCKET_RETRY_DELAY_MS = 1200;
const VIEWER_METRICS_DEBOUNCE_MS = 250;

export function DesktopSessionView({
  sessionId,
  protocol,
  viewerConfig,
  onReconnect,
  onDisconnect,
}: DesktopSessionViewProps) {
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const text = useMemo(() => getDesktopSessionText(t), [t]);
  const [snapshot, setSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const scaleMode: ScaleMode = viewerConfig?.scalingMode ?? "fit";
  const zoomInput = String(viewerConfig?.scalePercent ?? 125);
  const [, setProfileState] =
    useState<DesktopPerformanceProfile>("wanBalanced");
  const [targetFpsInput, setTargetFpsInput] = useState("30");
  const [bandwidthMode, setBandwidthMode] = useState<BandwidthMode>("auto");
  const [bandwidthLimitInput, setBandwidthLimitInput] = useState("0");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [viewerStats, setViewerStats] = useState<ViewerStats>({
    droppedRecords: 0,
    queuedRecords: 0,
    surface: { width: 0, height: 0 },
  });
  const [isRecording, setIsRecording] = useState(false);
  const [socketState, setSocketState] = useState<
    "connecting" | "open" | "closed"
  >("closed");
  const [canvasMountKey, setCanvasMountKey] = useState(0);
  const [rendererBackendPreference, setRendererBackendPreference] =
    useState<VncRendererBackendPreference>("auto");
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordinatorRef = useRef<VncStandaloneRenderCoordinator | null>(null);
  const desktopSocketRef = useRef<DesktopWebSocketClient | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const connectInFlightRef = useRef(false);
  const allowReconnectRef = useRef(true);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const cursorShapeRef = useRef<DesktopCursorShapeRecordV2 | null>(null);
  const cursorStateRef = useRef<ViewerCursorState | null>(null);
  const pendingPointerRef = useRef<{
    x: number;
    y: number;
    buttons: number;
  } | null>(null);
  const pointerFlushFrameRef = useRef<number | null>(null);
  const resizeDebounceRef = useRef<number | null>(null);
  const appliedSessionPrefsRef = useRef<string | null>(null);
  const adaptiveStatsRef = useRef({
    overloadHits: 0,
    stableHits: 0,
    lastDropped: 0,
  });
  const [adaptiveDegraded, setAdaptiveDegraded] = useState(false);
  const snapshotPollIntervalMs = lowPerfMode ? 12000 : 5000;
  const managedPerformance = protocol === "rdp";
  const preserveAspectRatio = viewerConfig?.preserveAspectRatio ?? true;
  const keyPassthrough = viewerConfig?.keyPassthrough ?? true;

  const syncSnapshot = useCallback((next: DesktopSessionSnapshot) => {
    syncDesktopSnapshot(
      next,
      setSnapshot,
      setClipboardText,
      setStatusMessage,
      setProfileState,
      setTargetFpsInput,
      setBandwidthMode,
      setBandwidthLimitInput,
    );
  }, []);

  const pushEventLog = useCallback((message: string | null | undefined) => {
    if (!message) {
      return;
    }
    setEventLog((current) => [message, ...current].slice(0, 24));
  }, []);

  const syncViewerStatsState = useCallback((next: ViewerStats) => {
    setViewerStats((current) => syncDesktopViewerStats(current, next));
  }, []);

  const mergeSnapshotFields = useCallback(
    (event: DesktopViewerControlEventV2) => {
      setSnapshot((current) => mergeDesktopSnapshotFields(current, event));
    },
    [],
  );

  const syncCursorOverlay = useCallback(() => {
    syncDesktopCursorOverlay({
      surface: surfaceRef.current,
      canvas: canvasRef.current,
      overlay: cursorOverlayRef.current,
      cursorCanvas: cursorCanvasRef.current,
      cursor: cursorStateRef.current,
      cursorShape: cursorShapeRef.current,
    });
  }, []);

  const drawCursorShape = useCallback(
    (cursor: DesktopCursorShapeRecordV2 | null) => {
      drawDesktopCursorShape(cursorCanvasRef.current, cursor);
    },
    [],
  );

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const sendCommand = useCallback(async (frame: DesktopSocketClientMessage) => {
    const client = desktopSocketRef.current;
    if (!client || client.getState() !== "open") {
      throw new Error("Desktop websocket is not connected");
    }
    await client.send(frame);
  }, []);

  const handleReconnectSession = useCallback(() => {
    allowReconnectRef.current = false;
    clearReconnectTimer();
    desktopSocketRef.current?.close();
    void onReconnect?.();
  }, [clearReconnectTimer, onReconnect]);

  const handleDisconnectSession = useCallback(() => {
    allowReconnectRef.current = false;
    clearReconnectTimer();
    void (async () => {
      try {
        await sendCommand({ type: "close" });
      } catch {
        // Ignore close failures during shutdown.
      }
      await onDisconnect?.();
    })();
  }, [clearReconnectTimer, onDisconnect, sendCommand]);

  useEffect(() => {
    void getDesktopSessionSnapshot(sessionId)
      .then(ensureApiValue)
      .then(syncSnapshot)
      .catch(() => undefined);
  }, [sessionId, syncSnapshot]);

  useEffect(() => {
    allowReconnectRef.current = true;
    clearReconnectTimer();
    connectInFlightRef.current = false;

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let coordinator: VncStandaloneRenderCoordinator | null = null;
    try {
      const renderer = new VncStandaloneRenderer(canvas, {
        backendPreference: rendererBackendPreference,
      });
      coordinator = new VncStandaloneRenderCoordinator(renderer, () => {
        const recoveryMessage =
          "VNC viewer backlog overflowed; requesting a full refresh to recover the framebuffer.";
        queueMicrotask(() => {
          setStatusMessage(recoveryMessage);
          pushEventLog(recoveryMessage);
        });
        void sendCommand({ type: "refresh", full: true }).catch(() => undefined);
      });
    } catch (error) {
      if (
        error instanceof VncRendererInitializationError &&
        error.retryWithFreshCanvas &&
        rendererBackendPreference !== error.preferredBackend
      ) {
        const fallbackMessage =
          "WebGL2 initialization failed; switching VNC viewer to Canvas2D fallback.";
        queueMicrotask(() => {
          setStatusMessage(fallbackMessage);
          pushEventLog(fallbackMessage);
          setRendererBackendPreference(error.preferredBackend);
          setCanvasMountKey((current) => current + 1);
        });
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      queueMicrotask(() => {
        setStatusMessage(message);
      });
      return;
    }

    coordinator.setCursorListener((cursor) => {
      cursorShapeRef.current = cursor;
      const current = cursorStateRef.current;
      cursorStateRef.current = {
        x: current?.x ?? cursor.x,
        y: current?.y ?? cursor.y,
        hotspotX: cursor.hotspotX,
        hotspotY: cursor.hotspotY,
        width: cursor.width,
        height: cursor.height,
        visible: current?.visible ?? cursor.visible,
      };
      drawCursorShape(cursor);
      syncCursorOverlay();
    });
    coordinatorRef.current = coordinator;

    let disposed = false;

    const client = new DesktopWebSocketClient({
      onStateChange: (state) => {
        if (disposed) {
          return;
        }
        setSocketState(state);
        if (state === "open") {
          clearReconnectTimer();
          setStatusMessage("");
          return;
        }
        if (!allowReconnectRef.current) {
          return;
        }
        clearReconnectTimer();
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          void connectDesktopSocket();
        }, SOCKET_RETRY_DELAY_MS);
      },
      onControlEvent: (message) => {
        if (disposed) {
          return;
        }
        const event = message.event;
        if (event.snapshot) {
          syncSnapshot(event.snapshot);
        } else {
          mergeSnapshotFields(event);
        }

        if (event.message) {
          setStatusMessage(event.message);
          pushEventLog(event.message);
        }
        if (event.clipboard !== undefined) {
          setClipboardText(event.clipboard ?? "");
        }
        if (event.cursor) {
          cursorStateRef.current = event.cursor;
          syncCursorOverlay();
        }
        if (event.kind === "bell" && !event.message) {
          pushEventLog("Remote desktop bell");
        }
      },
      onBinaryFrame: (payload) => {
        if (disposed || !coordinator) {
          return;
        }
        coordinator.enqueueBytes(payload);
        syncViewerStatsState(coordinator.getStats());
      },
      onError: (message) => {
        if (disposed) {
          return;
        }
        setStatusMessage(message);
        pushEventLog(message);
      },
    });
    desktopSocketRef.current = client;

    const connectDesktopSocket = async () => {
      if (disposed || connectInFlightRef.current) {
        return;
      }
      connectInFlightRef.current = true;
      try {
        const config = ensureApiValue(
          await getDesktopRealtimeConfig(sessionId),
        );
        if (disposed) {
          return;
        }
        await client.connect(config);
      } catch (error) {
        if (disposed) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setStatusMessage(message);
        pushEventLog(message);
        if (allowReconnectRef.current) {
          clearReconnectTimer();
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            void connectDesktopSocket();
          }, SOCKET_RETRY_DELAY_MS);
        }
      } finally {
        connectInFlightRef.current = false;
      }
    };

    void connectDesktopSocket();

    return () => {
      disposed = true;
      allowReconnectRef.current = false;
      clearReconnectTimer();
      connectInFlightRef.current = false;
      desktopSocketRef.current = null;
      client.close();
      if (pointerFlushFrameRef.current !== null) {
        window.cancelAnimationFrame(pointerFlushFrameRef.current);
        pointerFlushFrameRef.current = null;
      }
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
      pendingPointerRef.current = null;
      cursorShapeRef.current = null;
      cursorStateRef.current = null;
      drawCursorShape(null);
      syncCursorOverlay();
      coordinator.destroy();
      coordinatorRef.current = null;
    };
  }, [
    clearReconnectTimer,
    drawCursorShape,
    mergeSnapshotFields,
    rendererBackendPreference,
    pushEventLog,
    sendCommand,
    sessionId,
    syncCursorOverlay,
    syncSnapshot,
    syncViewerStatsState,
    canvasMountKey,
  ]);

  useEffect(() => {
    if (socketState !== "open") {
      return;
    }
    void sendCommand({ type: "pause", paused: false }).catch(() => undefined);
  }, [sendCommand, socketState]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      void getDesktopSessionSnapshot(sessionId)
        .then(ensureApiValue)
        .then((next) => {
          syncSnapshot(next);
          if (coordinatorRef.current) {
            syncViewerStatsState(coordinatorRef.current.getStats());
          }
        })
        .catch(() => undefined);
    }, snapshotPollIntervalMs);
    return () => window.clearInterval(poll);
  }, [
    sessionId,
    snapshotPollIntervalMs,
    syncSnapshot,
    syncViewerStatsState,
  ]);

  useEffect(() => {
    if (socketState !== "open") {
      return;
    }
    const timer = window.setTimeout(() => {
      void sendCommand({
        type: "viewerMetrics",
        queuedRecords: viewerStats.queuedRecords,
        droppedRecords: viewerStats.droppedRecords,
      }).catch(ignoreDesktopSessionGone);
    }, VIEWER_METRICS_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    sendCommand,
    socketState,
    viewerStats.droppedRecords,
    viewerStats.queuedRecords,
  ]);

  useEffect(() => {
    if (!managedPerformance) {
      adaptiveStatsRef.current = { overloadHits: 0, stableHits: 0, lastDropped: 0 };
      appliedSessionPrefsRef.current = null;
      queueMicrotask(() => {
        setAdaptiveDegraded(false);
      });
      return;
    }
    adaptiveStatsRef.current = { overloadHits: 0, stableHits: 0, lastDropped: 0 };
    appliedSessionPrefsRef.current = null;
    queueMicrotask(() => {
      setAdaptiveDegraded(false);
    });
  }, [managedPerformance, sessionId]);

  useEffect(() => {
    if (!managedPerformance) {
      return;
    }
    const queueDepth = Math.max(
      snapshot?.transport.queueDepth ?? 0,
      snapshot?.transport.viewerQueueDepth ?? 0,
      snapshot?.transport.backlog ?? 0,
      viewerStats.queuedRecords,
    );
    const droppedFrames = Math.max(
      snapshot?.transport.droppedFrames ?? 0,
      snapshot?.transport.viewerDroppedFrames ?? 0,
      viewerStats.droppedRecords,
    );
    const droppedGrowing = droppedFrames > adaptiveStatsRef.current.lastDropped;
    adaptiveStatsRef.current.lastDropped = droppedFrames;

    if (queueDepth >= 4 || droppedGrowing) {
      adaptiveStatsRef.current.overloadHits += 1;
      adaptiveStatsRef.current.stableHits = 0;
      if (adaptiveStatsRef.current.overloadHits >= 3) {
        queueMicrotask(() => {
          setAdaptiveDegraded(true);
        });
      }
      return;
    }

    adaptiveStatsRef.current.overloadHits = 0;
    if (!adaptiveDegraded) {
      adaptiveStatsRef.current.stableHits = 0;
      return;
    }

    adaptiveStatsRef.current.stableHits += 1;
    if (adaptiveStatsRef.current.stableHits >= 5) {
      adaptiveStatsRef.current.stableHits = 0;
      queueMicrotask(() => {
        setAdaptiveDegraded(false);
      });
    }
  }, [
    adaptiveDegraded,
    managedPerformance,
    snapshot?.transport.backlog,
    snapshot?.transport.droppedFrames,
    snapshot?.transport.queueDepth,
    snapshot?.transport.viewerDroppedFrames,
    snapshot?.transport.viewerQueueDepth,
    viewerStats.droppedRecords,
    viewerStats.queuedRecords,
  ]);

  const desiredDesktopProfile = snapshot?.profile ?? "wanBalanced";
  const desiredDesktopFps = snapshot?.metadata.targetFps ?? (lowPerfMode ? 24 : 30);
  const effectiveDesktopProfile = adaptiveDegraded
    ? "wanBalanced"
    : desiredDesktopProfile;
  const effectiveDesktopTargetFps = adaptiveDegraded
    ? Math.min(desiredDesktopFps, 24)
    : desiredDesktopFps;

  useEffect(() => {
    if (!managedPerformance || !snapshot || socketState !== "open") {
      return;
    }

    const nextKey = `${sessionId}:${effectiveDesktopProfile}:${effectiveDesktopTargetFps}`;
    if (appliedSessionPrefsRef.current === nextKey) {
      return;
    }

    appliedSessionPrefsRef.current = nextKey;
    queueMicrotask(() => {
      setProfileState(effectiveDesktopProfile);
      setTargetFpsInput(String(effectiveDesktopTargetFps));
    });
    void sendCommand({
      type: "profile",
      profile: effectiveDesktopProfile,
    }).catch((error) => setStatusMessage(String(error)));
    void sendCommand({
      type: "targetFps",
      targetFps: effectiveDesktopTargetFps,
    }).catch((error) => setStatusMessage(String(error)));
  }, [
    effectiveDesktopProfile,
    effectiveDesktopTargetFps,
    managedPerformance,
    sendCommand,
    sessionId,
    snapshot,
    socketState,
  ]);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      syncCursorOverlay();
      if (
        !entry ||
        !snapshot?.capabilities.remoteResize ||
        (snapshot.state !== "connected" &&
          snapshot.state !== "ready" &&
          snapshot.state !== "degraded")
      ) {
        return;
      }
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
      }
      resizeDebounceRef.current = window.setTimeout(() => {
        resizeDebounceRef.current = null;
        void resizeDesktopSession({
          sessionId,
          width: Math.max(640, Math.round(entry.contentRect.width)),
          height: Math.max(420, Math.round(entry.contentRect.height)),
        })
          .then(ensureApiSuccess)
          .catch(() => undefined);
      }, 200);
    });
    if (surfaceRef.current) {
      observer.observe(surfaceRef.current);
    }
    return () => {
      observer.disconnect();
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
    };
  }, [sessionId, snapshot?.capabilities.remoteResize, snapshot?.state, syncCursorOverlay]);

  useEffect(() => {
    syncCursorOverlay();
  });

  useEffect(() => {
    coordinatorRef.current?.setImageSmoothing(scaleMode !== "actual");
  }, [scaleMode]);

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const baseCanvasStyle = resolveDesktopCanvasStyle(
    scaleMode,
    remoteWidth,
    remoteHeight,
    zoomInput,
    preserveAspectRatio,
  );
  const immersiveCanvasStyle =
    protocol === "vnc" && scaleMode === "fill"
      ? {
          width: "100%",
          height: "100%",
          objectFit: preserveAspectRatio ? "cover" : "fill",
        }
      : baseCanvasStyle;

  const sessionInteractive =
    snapshot?.state === "connected" ||
    snapshot?.state === "ready" ||
    snapshot?.state === "degraded";
  const displayPaused = snapshot?.metadata.displayPaused ?? false;
  const {
    onRefresh,
    onFullRefresh,
    onTogglePause,
    onReconnectAction,
    onDisconnectAction,
    onScreenshot,
    onToggleRecording,
    handlePointerSend,
    handleWheelSend,
    handleKeyDownSend,
    handleKeyUpSend,
    onPushClipboard,
    releasePressedKeys,
  } = useDesktopSessionActions({
    protocol,
    snapshot,
    sessionInteractive,
    displayPaused,
    isRecording,
    targetFpsInput,
    bandwidthMode,
    bandwidthLimitInput,
    clipboardText,
    remoteWidth,
    remoteHeight,
    canvasRef,
    surfaceRef,
    pendingPointerRef,
    pointerFlushFrameRef,
    mediaRecorderRef,
    recordingChunksRef,
    pressedKeysRef,
    sendCommand,
    onReconnect: handleReconnectSession,
    onDisconnect: handleDisconnectSession,
    setProfileState,
    setStatusMessage,
    setIsRecording,
  });
  const viewerOnline = socketState === "open" || Boolean(snapshot?.transport.viewerAttached);
  const statusText =
    statusMessage ||
    (!sessionInteractive
      ? text.waiting
      : `${viewerOnline ? t("desktopSessionView.viewer") : t("desktopSessionView.detached")} / ${snapshot?.workerState ?? "--"}`);

  useEffect(() => {
    window.addEventListener("blur", releasePressedKeys);
    return () => {
      window.removeEventListener("blur", releasePressedKeys);
      releasePressedKeys();
    };
  }, [releasePressedKeys]);

  const onSendKeyCombo = useCallback(
    (keys: string[]) => {
      sendDesktopKeyCombo(keys, ({ key, down }) =>
        sendCommand({ type: "key", key, down }),
      );
    },
    [sendCommand],
  );
  const floatingToolbar = protocol === "vnc";
  const immersiveLayout = protocol === "vnc";

  return (
    <div
      className={`relative flex h-full min-h-0 flex-col ${
        floatingToolbar ? "" : "gap-4"
      } ${immersiveLayout ? "overflow-hidden bg-black" : ""}`}
    >
      {floatingToolbar ? (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={isRecording}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onToggleRecording={onToggleRecording}
          floating
          className="absolute inset-x-0 top-1 z-30 flex justify-center pt-1"
        />
      ) : (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={isRecording}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onToggleRecording={onToggleRecording}
        />
      )}

      {immersiveLayout ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            lowPerfMode={lowPerfMode}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={immersiveCanvasStyle}
            canvasKey={canvasMountKey}
            statusText={statusText}
            keyPassthrough={keyPassthrough}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
            immersive
          />

          <div className="group pointer-events-auto absolute right-3 top-3 bottom-3 z-20 flex w-12 items-stretch justify-end transition-[width] duration-200 ease-out hover:w-[min(26rem,38vw)] focus-within:w-[min(26rem,38vw)]">
            <div className="min-w-0 flex-1 translate-x-4 opacity-0 transition-all duration-200 ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100">
              <DesktopSessionSidebar
                snapshot={snapshot}
                clipboardText={clipboardText}
                clipboardEnabled={snapshot?.capabilities.clipboard ?? false}
                keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
                viewerStats={viewerStats}
                remoteWidth={remoteWidth}
                remoteHeight={remoteHeight}
                specialKeys={SPECIAL_KEYS}
                onClipboardTextChange={setClipboardText}
                onPushClipboard={onPushClipboard}
                onSendKeyCombo={onSendKeyCombo}
                variant="singleCard"
                className="h-full"
              />
            </div>
            <div className="ml-2 flex w-12 shrink-0 items-center justify-center">
              <div className="flex h-28 w-12 items-center justify-center rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_84%,transparent)] text-[color:var(--theme-text-secondary)] shadow-[0_14px_32px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md transition-colors duration-200 group-hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)] group-focus-within:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)]">
                <div className="flex flex-col items-center gap-2">
                  <LayoutPanelLeft className="h-4 w-4" />
                  <ChevronLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 group-focus-within:-translate-x-0.5" />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            lowPerfMode={lowPerfMode}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={baseCanvasStyle}
            canvasKey={canvasMountKey}
            statusText={statusText}
            keyPassthrough={keyPassthrough}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
          />

          <DesktopSessionSidebar
            snapshot={snapshot}
            clipboardText={clipboardText}
            clipboardEnabled={snapshot?.capabilities.clipboard ?? false}
            keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
            viewerStats={viewerStats}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            specialKeys={SPECIAL_KEYS}
            onClipboardTextChange={setClipboardText}
            onPushClipboard={onPushClipboard}
            onSendKeyCombo={onSendKeyCombo}
          />
        </div>
      )}
    </div>
  );
}
