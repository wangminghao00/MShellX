"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDesktopRealtimeConfig, type DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import {
  getDesktopSessionSnapshot,
  type DesktopPerformanceProfile,
  type DesktopSessionDescriptor,
  type DesktopSessionSnapshot,
  type DesktopViewerControlEventV2,
} from "@services/api/desktop-sessions";
import { DesktopWebSocketClient } from "@services/client/desktop-websocket-client";
import { ensureApiValue } from "@services/client/tauri-client";
import type { DesktopCursorShapeRecordV2 } from "@services/desktop/desktop-gl-renderer";
import {
  VncRendererInitializationError,
  type VncRendererBackendPreference,
  VncStandaloneRenderer,
  VncStandaloneRenderCoordinator,
} from "@services/desktop/vnc-renderer";
import {
  ignoreDesktopSessionGone,
  isDesktopSessionGoneError,
} from "./desktop-session-errors";
import {
  clearQueuedDesktopPointerSend,
  type DesktopPendingPointerPayload,
} from "./desktop-session-pointer";
import {
  drawDesktopCursorShape,
  mergeDesktopSnapshotFields,
  syncDesktopCursorOverlay,
  syncDesktopSnapshot,
  syncDesktopViewerStats,
  type BandwidthMode,
  type ScaleMode,
  type ViewerCursorState,
  type ViewerStats,
} from "./desktop-session-helpers";
import { applyVncLaunchWindowRouting } from "./vnc-window-routing";
import { useRollingFrameRate } from "./use-rolling-frame-rate";
import { playDesktopBellTone } from "./desktop-session-bell";

const SOCKET_RETRY_DELAY_MS = 1200;
const VIEWER_METRICS_DEBOUNCE_MS = 250;

type UseVncViewerRuntimeArgs = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  viewerConfig?: DesktopSessionDescriptor["viewer"] | null;
  launchVncParams?: Record<string, unknown> | null;
  fullScreenChangeResolution: boolean;
  audioVolume: number;
  scaleMode: ScaleMode;
  managedPerformance: boolean;
  rendererBackendPreference: VncRendererBackendPreference;
  setRendererBackendPreference: React.Dispatch<React.SetStateAction<VncRendererBackendPreference>>;
  setClipboardText: (value: string) => void;
  setProfileState: (value: DesktopPerformanceProfile) => void;
  setTargetFpsInput: (value: string) => void;
  setBandwidthMode: (value: BandwidthMode) => void;
  setBandwidthLimitInput: (value: string) => void;
};

export function useVncViewerRuntime({
  sessionId,
  protocol,
  viewerConfig,
  launchVncParams,
  fullScreenChangeResolution,
  audioVolume,
  scaleMode,
  managedPerformance,
  rendererBackendPreference,
  setRendererBackendPreference,
  setClipboardText,
  setProfileState,
  setTargetFpsInput,
  setBandwidthMode,
  setBandwidthLimitInput,
}: UseVncViewerRuntimeArgs) {
  const [snapshot, setSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [, setStatusMessageState] = useState("");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [viewerStats, setViewerStats] = useState<ViewerStats>({
    droppedRecords: 0,
    queuedRecords: 0,
    surface: { width: 0, height: 0 },
  });
  const [socketState, setSocketState] = useState<"connecting" | "open" | "closed">("closed");
  const [immersiveSidebarPinned, setImmersiveSidebarPinned] = useState(false);
  const [canvasMountKey, setCanvasMountKey] = useState(0);
  const [rendererBackend, setRendererBackend] = useState<string | null>(null);
  const [viewerMetricsBurstNonce, setViewerMetricsBurstNonce] = useState(0);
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
  const autoRecordingStartedRef = useRef(false);
  const cursorShapeRef = useRef<DesktopCursorShapeRecordV2 | null>(null);
  const cursorStateRef = useRef<ViewerCursorState | null>(null);
  const pendingPointerRef = useRef<DesktopPendingPointerPayload | null>(null);
  const pointerFlushFrameRef = useRef<number | null>(null);
  const pointerFlushTimeoutRef = useRef<number | null>(null);
  const lastPointerSentRef = useRef<{ x: number; y: number; buttons: number } | null>(null);
  const viewerStatsFrameRef = useRef<number | null>(null);
  const resizeDebounceRef = useRef<number | null>(null);
  const appliedSessionPrefsRef = useRef<string | null>(null);
  const appliedWindowRouteRef = useRef<string | null>(null);
  const bellAudioContextRef = useRef<AudioContext | null>(null);
  const fullscreenResizeRestoreRef = useRef<{ width: number; height: number } | null>(null);
  const latestSnapshotRef = useRef<DesktopSessionSnapshot | null>(null);
  const adaptiveStatsRef = useRef({
    overloadHits: 0,
    stableHits: 0,
    lastDropped: 0,
  });
  const [adaptiveDegraded, setAdaptiveDegraded] = useState(false);
  const waitingForRecoveryFrameRef = useRef(false);

  const setStatusMessage = useCallback((value: string) => {
    setStatusMessageState(value);
  }, []);

  const syncSnapshot = useCallback((next: DesktopSessionSnapshot) => {
    latestSnapshotRef.current = next;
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
  }, [
    setBandwidthLimitInput,
    setBandwidthMode,
    setClipboardText,
    setProfileState,
    setStatusMessage,
    setTargetFpsInput,
  ]);

  const pushEventLog = useCallback((message: string | null | undefined) => {
    if (!message) {
      return;
    }
    setEventLog((current) => [message, ...current].slice(0, 24));
  }, []);

  const clearEventLog = useCallback(() => {
    setEventLog([]);
  }, []);

  const syncViewerStatsState = useCallback((next: ViewerStats) => {
    setViewerStats((current) => syncDesktopViewerStats(current, next));
  }, []);

  const scheduleViewerStatsSync = useCallback(() => {
    if (viewerStatsFrameRef.current !== null) {
      return;
    }
    viewerStatsFrameRef.current = window.requestAnimationFrame(() => {
      viewerStatsFrameRef.current = null;
      const coordinator = coordinatorRef.current;
      if (!coordinator) {
        return;
      }
      syncViewerStatsState(coordinator.getStats());
    });
  }, [syncViewerStatsState]);

  const mergeSnapshotFields = useCallback((event: DesktopViewerControlEventV2) => {
    setSnapshot((current) => mergeDesktopSnapshotFields(current, event));
  }, []);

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

  const drawCursorShape = useCallback((cursor: DesktopCursorShapeRecordV2 | null) => {
    drawDesktopCursorShape(cursorCanvasRef.current, cursor);
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const stopReconnectForSessionGone = useCallback((message: string) => {
    if (!isDesktopSessionGoneError(message)) {
      return false;
    }
    allowReconnectRef.current = false;
    clearReconnectTimer();
    desktopSocketRef.current?.close();
    return true;
  }, [clearReconnectTimer]);

  const sendCommand = useCallback(async (frame: DesktopSocketClientMessage) => {
    const client = desktopSocketRef.current;
    if (!client || client.getState() !== "open") {
      throw new Error("Desktop websocket is not connected");
    }
    await client.send(frame);
  }, []);

  const closeRealtimeSocket = useCallback(() => {
    allowReconnectRef.current = false;
    clearReconnectTimer();
    desktopSocketRef.current?.close();
  }, [clearReconnectTimer]);

  const sendResizeCommand = useCallback(
    async (width: number, height: number) => {
      await sendCommand({
        type: "session.resize",
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
      });
    },
    [sendCommand],
  );

  useEffect(() => {
    void getDesktopSessionSnapshot(sessionId)
      .then(ensureApiValue)
      .then(syncSnapshot)
      .catch(() => undefined);
  }, [sessionId, syncSnapshot]);

  useEffect(() => {
    latestSnapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    if (
      protocol !== "vnc" ||
      !viewerConfig ||
      !launchVncParams ||
      appliedWindowRouteRef.current === sessionId
    ) {
      return;
    }

    let cancelled = false;
    appliedWindowRouteRef.current = sessionId;

    void applyVncLaunchWindowRouting({
      viewerConfig,
      vncParams: launchVncParams,
    })
      .then((note) => {
        if (!cancelled && note) {
          setStatusMessageState((current) => current || note);
        }
      })
      .catch(() => {
        if (!cancelled) {
          appliedWindowRouteRef.current = null;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [launchVncParams, protocol, sessionId, viewerConfig]);

  useEffect(() => {
    if (
      protocol !== "vnc" ||
      !fullScreenChangeResolution ||
      !viewerConfig?.dynamicResolution
    ) {
      return;
    }

    const resizeToSurface = () => {
      const surface = surfaceRef.current;
      if (!surface) {
        return;
      }
      const rect = surface.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (width <= 0 || height <= 0) {
        return;
      }
      if (!fullscreenResizeRestoreRef.current && latestSnapshotRef.current) {
        fullscreenResizeRestoreRef.current = {
          width: latestSnapshotRef.current.metadata.width,
          height: latestSnapshotRef.current.metadata.height,
        };
      }
      void sendResizeCommand(width, height).catch(() => undefined);
    };

    const scheduleResizeToSurface = () => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resizeToSurface);
      });
    };

    if (viewerConfig?.launchWindowMode === "maximized") {
      scheduleResizeToSurface();
    }

    const handleFullscreenChange = () => {
      if (document.fullscreenElement === surfaceRef.current) {
        scheduleResizeToSurface();
        return;
      }
      const restore = fullscreenResizeRestoreRef.current;
      fullscreenResizeRestoreRef.current = null;
      if (!restore) {
        return;
      }
      void sendResizeCommand(
        restore.width,
        restore.height,
      ).catch(() => undefined);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [
    fullScreenChangeResolution,
    protocol,
    sessionId,
    sendResizeCommand,
    viewerConfig?.dynamicResolution,
    viewerConfig?.launchWindowMode,
  ]);

  useEffect(() => {
    allowReconnectRef.current = true;
    clearReconnectTimer();
    connectInFlightRef.current = false;
    autoRecordingStartedRef.current = false;
    waitingForRecoveryFrameRef.current = false;

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let coordinator: VncStandaloneRenderCoordinator | null = null;
    try {
      const renderer = new VncStandaloneRenderer(canvas, {
        backendPreference: rendererBackendPreference,
      });
      queueMicrotask(() => {
        setRendererBackend(renderer.getBackendLabel());
      });
      coordinator = new VncStandaloneRenderCoordinator(renderer, () => {
        if (waitingForRecoveryFrameRef.current) {
          return;
        }
        waitingForRecoveryFrameRef.current = true;
        const recoveryMessage =
          "Desktop viewer backlog overflowed; waiting for backend recovery frame.";
        queueMicrotask(() => {
          setStatusMessage(recoveryMessage);
          pushEventLog(recoveryMessage);
          setViewerMetricsBurstNonce((current) => current + 1);
        });
      });
    } catch (error) {
      if (
        error instanceof VncRendererInitializationError &&
        error.retryWithFreshCanvas &&
        rendererBackendPreference !== error.preferredBackend
      ) {
        const retryTarget =
          error.preferredBackend === "webgl1"
            ? "WebGL1 on a fresh canvas"
            : "Canvas2D on a fresh canvas";
        const fallbackMessage = `${error.message} Retrying with ${retryTarget}.`;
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
        setRendererBackend(null);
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
      onSnapshot: (message) => {
        if (disposed) {
          return;
        }
        syncSnapshot(message.snapshot);
        if (coordinator) {
          syncViewerStatsState(coordinator.getStats());
        }
      },
      onDelta: (message) => {
        if (disposed) {
          return;
        }
        const event = message.event;
        mergeSnapshotFields(event);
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
        if (event.kind === "bell") {
          if (!event.message) {
            pushEventLog("Remote desktop bell");
          }
          playDesktopBellTone(audioVolume, bellAudioContextRef);
        }
      },
      onBinaryFrame: (payload) => {
        if (disposed || !coordinator) {
          return;
        }
        coordinator.enqueueBytes(payload);
        scheduleViewerStatsSync();
      },
      onError: (message) => {
        if (disposed) {
          return;
        }
        setStatusMessage(message);
        pushEventLog(message);
        stopReconnectForSessionGone(message);
      },
    });
    desktopSocketRef.current = client;

    const connectDesktopSocket = async () => {
      if (disposed || connectInFlightRef.current) {
        return;
      }
      connectInFlightRef.current = true;
      try {
        const config = ensureApiValue(await getDesktopRealtimeConfig(sessionId));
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
        if (stopReconnectForSessionGone(message)) {
          return;
        }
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
      waitingForRecoveryFrameRef.current = false;
      client.close();
      clearQueuedDesktopPointerSend({
        pendingPointerRef,
        pointerFlushFrameRef,
        pointerFlushTimeoutRef,
        lastPointerSentRef,
      });
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
      cursorShapeRef.current = null;
      cursorStateRef.current = null;
      if (viewerStatsFrameRef.current !== null) {
        window.cancelAnimationFrame(viewerStatsFrameRef.current);
        viewerStatsFrameRef.current = null;
      }
      setRendererBackend(null);
      drawCursorShape(null);
      syncCursorOverlay();
      coordinator.destroy();
      coordinatorRef.current = null;
    };
  }, [
      clearReconnectTimer,
      drawCursorShape,
      mergeSnapshotFields,
    pushEventLog,
    rendererBackendPreference,
    sessionId,
    setClipboardText,
    setRendererBackendPreference,
    setStatusMessage,
    syncCursorOverlay,
    syncSnapshot,
    scheduleViewerStatsSync,
    syncViewerStatsState,
    stopReconnectForSessionGone,
    viewerConfig,
    launchVncParams,
    protocol,
    canvasMountKey,
    audioVolume,
  ]);

  useEffect(() => {
    const interactive =
      snapshot?.state === "connected" ||
      snapshot?.state === "ready" ||
      snapshot?.state === "degraded";
    if (
      socketState !== "open" ||
      !snapshot?.metadata.displayPaused ||
      !interactive
    ) {
      return;
    }
    void sendCommand({ type: "session.pause", paused: false }).catch(() => undefined);
  }, [sendCommand, snapshot?.metadata.displayPaused, snapshot?.state, socketState]);

  useEffect(() => {
    if (socketState !== "open") {
      return;
    }
    const timer = window.setTimeout(() => {
      void sendCommand({
        type: "viewer.metrics",
        queuedRecords: viewerStats.queuedRecords,
        droppedRecords: viewerStats.droppedRecords,
        rendererBackend: rendererBackend ?? undefined,
      }).catch(ignoreDesktopSessionGone);
    }, VIEWER_METRICS_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    rendererBackend,
    sendCommand,
    socketState,
    viewerStats.droppedRecords,
    viewerStats.queuedRecords,
  ]);

  useEffect(() => {
    if (socketState !== "open" || viewerMetricsBurstNonce === 0) {
      return;
    }
    void sendCommand({
      type: "viewer.metrics",
      queuedRecords: viewerStats.queuedRecords,
      droppedRecords: viewerStats.droppedRecords,
      rendererBackend: rendererBackend ?? undefined,
    }).catch(ignoreDesktopSessionGone);
  }, [
    rendererBackend,
    sendCommand,
    socketState,
    viewerMetricsBurstNonce,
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
  const desiredDesktopFps = snapshot?.metadata.targetFps ?? 30;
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

    const shouldApplyProfile = snapshot.profile !== effectiveDesktopProfile;
    const shouldApplyTargetFps =
      snapshot.metadata.targetFps !== effectiveDesktopTargetFps;

    appliedSessionPrefsRef.current = nextKey;
    queueMicrotask(() => {
      setProfileState(effectiveDesktopProfile);
      setTargetFpsInput(String(effectiveDesktopTargetFps));
    });
    if (shouldApplyProfile) {
      void sendCommand({
        type: "session.profile",
        profile: effectiveDesktopProfile,
      }).catch((error) => setStatusMessage(String(error)));
    }
    if (shouldApplyTargetFps) {
      void sendCommand({
        type: "session.targetFps",
        targetFps: effectiveDesktopTargetFps,
      }).catch((error) => setStatusMessage(String(error)));
    }
  }, [
    effectiveDesktopProfile,
    effectiveDesktopTargetFps,
    managedPerformance,
    sendCommand,
    sessionId,
    setProfileState,
    setStatusMessage,
    setTargetFpsInput,
    snapshot,
    socketState,
  ]);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      syncCursorOverlay();
      if (
        !entry ||
        !viewerConfig?.dynamicResolution ||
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
        void sendResizeCommand(
          Math.max(640, Math.round(entry.contentRect.width)),
          Math.max(420, Math.round(entry.contentRect.height)),
        ).catch(() => undefined);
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
  }, [
    sendResizeCommand,
    snapshot?.capabilities.remoteResize,
    snapshot?.state,
    syncCursorOverlay,
    viewerConfig?.dynamicResolution,
  ]);

  useEffect(() => {
    syncCursorOverlay();
  }, [snapshot?.lastFrameAt, syncCursorOverlay]);

  useEffect(() => {
    coordinatorRef.current?.setImageSmoothing(scaleMode !== "actual");
  }, [scaleMode]);

  const sessionInteractive =
    snapshot?.state === "connected" ||
    snapshot?.state === "ready" ||
    snapshot?.state === "degraded";
  const displayPaused = snapshot?.metadata.displayPaused ?? false;
  const { rollingFps, idle: rollingFpsIdle } = useRollingFrameRate(snapshot);
  const effectiveRendererBackend =
    snapshot?.transport.viewerRendererBackend ?? rendererBackend ?? null;
  const viewerPressureRecovering =
    snapshot?.transport.viewerPressureState === "recovering";

  useEffect(() => {
    if (!viewerPressureRecovering) {
      waitingForRecoveryFrameRef.current = false;
    }
  }, [viewerPressureRecovering]);

  useEffect(() => {
    const mediaRecorder = mediaRecorderRef;
    const bellAudioContext = bellAudioContextRef;
    return () => {
      const recorder = mediaRecorder.current;
      const audioContext = bellAudioContext.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
      void audioContext?.close().catch(() => undefined);
      bellAudioContext.current = null;
    };
  }, []);

  return {
    snapshot,
    eventLog,
    clearEventLog,
    pushEventLog,
    viewerStats,
    socketState,
    immersiveSidebarPinned,
    canvasMountKey,
    surfaceRef,
    canvasRef,
    cursorOverlayRef,
    cursorCanvasRef,
    pressedKeysRef,
    pendingPointerRef,
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
    lastPointerSentRef,
    mediaRecorderRef,
    recordingChunksRef,
    autoRecordingStartedRef,
    setImmersiveSidebarPinned,
    setStatusMessage,
    sendCommand,
    closeRealtimeSocket,
    markAutoRecordingStarted: () => {
      autoRecordingStartedRef.current = true;
    },
    sessionInteractive,
    displayPaused,
    effectiveRendererBackend,
    viewerPressureRecovering,
    rollingFps,
    rollingFpsIdle,
  };
}
