"use client";

import { Channel } from "@tauri-apps/api/core";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import {
  resolveDesktopPerformanceProfile,
  resolveEffectiveDesktopColorDepth,
  resolveEffectiveDesktopFps,
  resolveEffectiveDesktopQuality,
} from "@models/config";
import { DesktopGlRenderer, DesktopRenderCoordinator, type DesktopCursorShapeRecordV2 } from "@services/runtime/desktop-viewer";
import {
  VncStandaloneRenderCoordinator,
  type VncRendererBackendMode,
  VncStandaloneRenderer,
} from "@services/runtime/vnc-standalone-renderer";
import {
  approveVncCertificate,
  attachDesktopViewer,
  configureDesktopBandwidth,
  detachDesktopViewer,
  getDesktopSessionSnapshot,
  importVncCustomCa,
  listVncCertificates,
  listVncCustomCas,
  refreshDesktopSession,
  resizeDesktopSession,
  revokeVncCertificate,
  revokeVncCustomCa,
  sendDesktopKey,
  sendDesktopPointer,
  setDesktopClipboard,
  setDesktopDisplayPaused,
  setDesktopFullscreen,
  setDesktopPerformanceProfile,
  setDesktopTargetFps,
  type DesktopPerformanceProfile,
  type DesktopSessionSnapshot,
  type DesktopViewerControlEventV2,
  type VncCustomCaCertificate,
  type VncTrustedCertificate,
} from "@services/api/desktop-sessions";
import { closeRuntimeSession, reconnectRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { createVncWheelButtonPulses, mapDesktopPointerButtons } from "@models/runtime/vnc-pointer";
import { useConfigStore } from "@stores/config/use-config-store";
import { WorkspaceDesktopSidebar } from "./workspace-desktop-sidebar";
import { useI18n } from "@hooks/app/use-i18n";
import {
  drawDesktopCursorShape,
  getWorkspaceDesktopViewText,
  SPECIAL_KEYS,
  syncDesktopCursorOverlay,
  type BandwidthMode,
  type DesktopCoordinatorLike,
  type ScaleMode,
  type ViewerCursorState,
} from "./workspace-desktop-view-helpers";
import { WorkspaceDesktopViewToolbar } from "./workspace-desktop-view-toolbar";
import { WorkspaceDesktopViewCanvas } from "./workspace-desktop-view-canvas";

type WorkspaceDesktopViewProps = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  isEnglish: boolean;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
};

export function WorkspaceDesktopView({
  sessionId,
  protocol,
  isEnglish,
  onReconnect,
  onDisconnect,
}: WorkspaceDesktopViewProps) {
  const { t } = useI18n();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const desktopFPS = useConfigStore((state) => state.config.desktopFPS);
  const desktopQuality = useConfigStore((state) => state.config.desktopQuality);
  const desktopColorDepth = useConfigStore((state) => state.config.desktopColorDepth);
  const text = useMemo(() => getWorkspaceDesktopViewText(t), [t]);
  const [snapshot, setSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [scaleMode, setScaleMode] = useState<ScaleMode>("fit");
  const [zoomInput, setZoomInput] = useState("125");
  const [profile, setProfileState] = useState<DesktopPerformanceProfile>("wanBalanced");
  const [targetFpsInput, setTargetFpsInput] = useState("30");
  const [bandwidthMode, setBandwidthMode] = useState<BandwidthMode>("auto");
  const [bandwidthLimitInput, setBandwidthLimitInput] = useState("0");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [viewerStats, setViewerStats] = useState({ droppedRecords: 0, queuedRecords: 0, surface: { width: 0, height: 0 } });
  const [trustedCertificates, setTrustedCertificates] = useState<VncTrustedCertificate[]>([]);
  const [customCas, setCustomCas] = useState<VncCustomCaCertificate[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordinatorRef = useRef<DesktopCoordinatorLike | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const certificateInputRef = useRef<HTMLInputElement | null>(null);
  const cursorShapeRef = useRef<DesktopCursorShapeRecordV2 | null>(null);
  const cursorStateRef = useRef<ViewerCursorState | null>(null);
  const pendingPointerRef = useRef<{ x: number; y: number; buttons: number } | null>(null);
  const pointerFlushFrameRef = useRef<number | null>(null);
  const resizeDebounceRef = useRef<number | null>(null);
  const appliedSessionPrefsRef = useRef<string | null>(null);
  const adaptiveStatsRef = useRef({ overloadHits: 0, stableHits: 0, lastDropped: 0 });
  const [adaptiveDegraded, setAdaptiveDegraded] = useState(false);
  const snapshotPollIntervalMs = lowPerfMode ? 15000 : 5000;

  const syncSnapshot = (next: DesktopSessionSnapshot) => {
    setSnapshot(next);
    setClipboardText(next.clipboardText ?? "");
    if (next.lastError) setStatusMessage(next.lastError);
    setProfileState(next.profile);
    setTargetFpsInput(String(next.metadata.targetFps));
    setBandwidthMode(next.metadata.bandwidthMode);
    setBandwidthLimitInput(String(next.metadata.bandwidthLimitKib));
  };

  const pushEventLog = (message: string | null | undefined) => {
    if (!message) return;
    setEventLog((current) => [message, ...current].slice(0, 24));
  };

  const syncViewerStatsState = (next: { droppedRecords: number; queuedRecords: number; surface: { width: number; height: number } }) => {
    setViewerStats((current) =>
      current.droppedRecords === next.droppedRecords &&
      current.queuedRecords === next.queuedRecords &&
      current.surface.width === next.surface.width &&
      current.surface.height === next.surface.height
        ? current
        : next
    );
  };

  const desiredDesktopQuality = useMemo(
    () => resolveEffectiveDesktopQuality({ desktopQuality, lowPerfMode }),
    [desktopQuality, lowPerfMode],
  );
  const desiredDesktopColorDepth = useMemo(
    () => resolveEffectiveDesktopColorDepth({ desktopColorDepth, lowPerfMode }),
    [desktopColorDepth, lowPerfMode],
  );
  const desiredDesktopProfile = useMemo(
    () =>
      resolveDesktopPerformanceProfile({
        desktopQuality: desiredDesktopQuality,
        desktopColorDepth: desiredDesktopColorDepth,
      }),
    [desiredDesktopColorDepth, desiredDesktopQuality],
  );
  const desiredDesktopFps = useMemo(
    () => resolveEffectiveDesktopFps({ desktopFPS, lowPerfMode }),
    [desktopFPS, lowPerfMode],
  );

  const mergeSnapshotFields = (event: DesktopViewerControlEventV2) => {
    setSnapshot((current) => {
      if (!current) return current;
      return {
        ...current,
        capabilities: event.capabilities ?? current.capabilities,
        metadata: {
          ...current.metadata,
          security:
            event.trust === undefined ? current.metadata.security : event.trust,
        },
        workerState: event.workerState ?? current.workerState,
        renderer: event.renderer ?? current.renderer,
        transport: event.transport ?? current.transport,
        clipboardText:
          event.clipboard === undefined ? current.clipboardText : event.clipboard,
      };
    });
  };

  const syncCursorOverlay = () => {
    syncDesktopCursorOverlay({
      surface: surfaceRef.current,
      canvas: canvasRef.current,
      overlay: cursorOverlayRef.current,
      cursorCanvas: cursorCanvasRef.current,
      cursor: cursorStateRef.current,
      cursorShape: cursorShapeRef.current,
    });
  };

  const drawCursorShape = (cursor: DesktopCursorShapeRecordV2 | null) => {
    drawDesktopCursorShape(cursorCanvasRef.current, cursor);
  };

  useEffect(() => {
    void getDesktopSessionSnapshot(sessionId).then(ensureApiValue).then(syncSnapshot).catch(() => undefined);
    if (protocol === "vnc") {
      void listVncCertificates(sessionId).then(ensureApiArray).then(setTrustedCertificates).catch(() => undefined);
      void listVncCustomCas(sessionId).then(ensureApiArray).then(setCustomCas).catch(() => undefined);
    }
  }, [protocol, sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    void setDesktopDisplayPaused({ sessionId, paused: false }).then(ensureApiSuccess).catch(() => undefined);
    return () => {
      void setDesktopDisplayPaused({ sessionId, paused: true }).then(ensureApiSuccess).catch(() => undefined);
    };
  }, [sessionId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rendererBackend: VncRendererBackendMode =
      lowPerfMode && protocol === "vnc" ? "canvas2d" : "auto";
    const coordinator =
      lowPerfMode && protocol === "vnc"
        ? new VncStandaloneRenderCoordinator(
            new VncStandaloneRenderer(canvas, rendererBackend),
          )
        : new DesktopRenderCoordinator(new DesktopGlRenderer(canvas));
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
    const controlChannel = new Channel<DesktopViewerControlEventV2>();
    controlChannel.onmessage = (event) => {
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
    };
    const frameChannel = new Channel<ArrayBuffer>();
    frameChannel.onmessage = (buffer) => {
      coordinator.enqueueBytes(buffer);
      syncViewerStatsState(coordinator.getStats());
    };
    void attachDesktopViewer({ sessionId, controlChannel, frameChannel }).then(ensureApiSuccess).catch((error) => setStatusMessage(String(error)));
    return () => {
      void detachDesktopViewer(sessionId).then(ensureApiSuccess).catch(() => undefined);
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
  }, [lowPerfMode, protocol, sessionId]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      void getDesktopSessionSnapshot(sessionId)
        .then(ensureApiValue)
        .then((next) => {
          syncSnapshot(next);
          if (coordinatorRef.current) syncViewerStatsState(coordinatorRef.current.getStats());
        })
        .catch(() => undefined);
    }, snapshotPollIntervalMs);
    return () => window.clearInterval(poll);
  }, [protocol, sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    adaptiveStatsRef.current = { overloadHits: 0, stableHits: 0, lastDropped: 0 };
    appliedSessionPrefsRef.current = null;
    queueMicrotask(() => {
      setAdaptiveDegraded(false);
    });
  }, [sessionId]);

  useEffect(() => {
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
    snapshot?.transport.backlog,
    snapshot?.transport.droppedFrames,
    snapshot?.transport.queueDepth,
    snapshot?.transport.viewerDroppedFrames,
    snapshot?.transport.viewerQueueDepth,
    viewerStats.droppedRecords,
    viewerStats.queuedRecords,
  ]);

  const effectiveDesktopProfile = adaptiveDegraded ? "wanBalanced" : desiredDesktopProfile;
  const effectiveDesktopTargetFps = adaptiveDegraded
    ? Math.min(desiredDesktopFps, 24)
    : desiredDesktopFps;

  useEffect(() => {
    if (!snapshot) return;

    const nextKey = `${sessionId}:${effectiveDesktopProfile}:${effectiveDesktopTargetFps}`;
    if (appliedSessionPrefsRef.current === nextKey) {
      return;
    }

    appliedSessionPrefsRef.current = nextKey;
    queueMicrotask(() => {
      setProfileState(effectiveDesktopProfile);
      setTargetFpsInput(String(effectiveDesktopTargetFps));
    });
    void setDesktopPerformanceProfile({
      sessionId,
      profile: effectiveDesktopProfile,
    }).then(ensureApiSuccess).catch((error) => setStatusMessage(String(error)));
    void setDesktopTargetFps({
      sessionId,
      targetFps: effectiveDesktopTargetFps,
    }).then(ensureApiSuccess).catch((error) => setStatusMessage(String(error)));
  }, [
    effectiveDesktopProfile,
    effectiveDesktopTargetFps,
    sessionId,
    snapshot,
  ]);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      syncCursorOverlay();
      if (
        !entry ||
        !snapshot?.capabilities.resize ||
        (snapshot.state !== "connected" &&
          snapshot.state !== "ready" &&
          snapshot.state !== "degraded")
      )
        return;
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
      }
      resizeDebounceRef.current = window.setTimeout(() => {
        resizeDebounceRef.current = null;
        void resizeDesktopSession({
          sessionId,
          width: Math.max(640, Math.round(entry.contentRect.width)),
          height: Math.max(420, Math.round(entry.contentRect.height)),
        }).then(ensureApiSuccess).catch(() => undefined);
      }, 200);
    });
    if (surfaceRef.current) observer.observe(surfaceRef.current);
    return () => {
      observer.disconnect();
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
    };
  }, [protocol, sessionId, snapshot?.capabilities.resize, snapshot?.state]);

  useEffect(() => {
    syncCursorOverlay();
  });

  useEffect(() => {
    coordinatorRef.current?.setImageSmoothing(scaleMode !== "actual");
  }, [scaleMode]);

  useEffect(() => {
    const releaseKeys = () => {
      const keys = Array.from(pressedKeysRef.current);
      pressedKeysRef.current.clear();
      for (const key of keys) {
        void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
      }
    };
    window.addEventListener("blur", releaseKeys);
    return () => {
      window.removeEventListener("blur", releaseKeys);
      releaseKeys();
    };
  }, [protocol, sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const next = document.fullscreenElement === surfaceRef.current;
      void setDesktopFullscreen({ sessionId, fullscreen: next }).then(ensureApiSuccess).catch(() => undefined);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [protocol, sessionId, snapshotPollIntervalMs]);

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const zoom = Math.min(300, Math.max(25, Number.parseInt(zoomInput, 10) || 125));
  const canvasStyle: CSSProperties =
    scaleMode === "actual"
      ? { width: `${remoteWidth}px`, height: `${remoteHeight}px` }
      : scaleMode === "custom"
        ? { width: `${Math.round((remoteWidth * zoom) / 100)}px`, height: `${Math.round((remoteHeight * zoom) / 100)}px` }
        : scaleMode === "fill"
          ? { width: "100%", height: "100%" }
          : { width: "100%", height: "auto" };

  const sessionInteractive =
    snapshot?.state === "connected" ||
    snapshot?.state === "ready" ||
    snapshot?.state === "degraded";
  const displayPaused = snapshot?.metadata.displayPaused ?? false;
  const reportActionError = (error: unknown) => {
    setStatusMessage(error instanceof Error ? error.message : String(error));
  };

  const resolveRemotePoint = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || remoteWidth <= 0 || remoteHeight <= 0 || rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return {
      x: Math.min(remoteWidth - 1, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * remoteWidth))),
      y: Math.min(remoteHeight - 1, Math.max(0, Math.round(((clientY - rect.top) / rect.height) * remoteHeight))),
    };
  };

  const queuePointerSend = (clientX: number, clientY: number, buttons: number) => {
    if (!sessionInteractive || !snapshot?.capabilities.pointerInput) return;
    const point = resolveRemotePoint(clientX, clientY);
    if (!point) return;
    pendingPointerRef.current = { ...point, buttons };
    if (pointerFlushFrameRef.current !== null) return;
    pointerFlushFrameRef.current = window.requestAnimationFrame(() => {
      pointerFlushFrameRef.current = null;
      const pending = pendingPointerRef.current;
      pendingPointerRef.current = null;
      if (!pending) return;
      void sendDesktopPointer({ sessionId, ...pending }).then(ensureApiSuccess);
    });
  };

  const sendKeyCombo = (keys: string[]) => {
    for (const key of keys) void sendDesktopKey({ sessionId, key, down: true }).then(ensureApiSuccess);
    for (const key of [...keys].reverse()) void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <WorkspaceDesktopViewToolbar
        profile={profile}
        t={t}
        text={text}
        displayPaused={displayPaused}
        isRecording={isRecording}
        lowPerfMode={lowPerfMode}
        snapshotState={snapshot?.state}
        rendererText={`${snapshot?.renderer.renderer ?? (lowPerfMode && protocol === "vnc" ? "canvas2d" : "webgl2")} / ${snapshot?.renderer.transport ?? "channel"}`}
        encodingText={snapshot?.transport.effectiveEncoding ?? "--"}
        fpsText={`${(snapshot?.transport.effectiveFps ?? 0).toFixed(1)} FPS`}
        decodeText={`${(snapshot?.transport.decodeMsAvg ?? 0).toFixed(1)} ms`}
        uploadText={`${(snapshot?.transport.uploadMsAvg ?? 0).toFixed(1)} ms`}
        onProfileChange={(value) => {
          setProfileState(value);
          void setDesktopPerformanceProfile({ sessionId, profile: value })
            .then(ensureApiSuccess)
            .catch(reportActionError);
        }}
        onRefresh={() =>
          void refreshDesktopSession({ sessionId, full: false })
            .then(ensureApiSuccess)
            .catch(reportActionError)
        }
        onFullRefresh={() =>
          void refreshDesktopSession({ sessionId, full: true })
            .then(ensureApiSuccess)
            .catch(reportActionError)
        }
        onTogglePause={() =>
          void setDesktopDisplayPaused({ sessionId, paused: !displayPaused })
            .then(ensureApiSuccess)
            .catch(reportActionError)
        }
        onToggleFullscreen={() => {
          if (document.fullscreenElement === surfaceRef.current) {
            void document.exitFullscreen().catch(() => undefined);
          } else {
            void surfaceRef.current?.requestFullscreen().catch(() => undefined);
          }
        }}
        onReconnect={() =>
          void reconnectRuntimeSession(sessionId)
            .then(ensureApiSuccess)
            .then(() => onReconnect?.())
            .catch((error) => setStatusMessage(String(error)))
        }
        onDisconnect={() =>
          void closeRuntimeSession(sessionId)
            .then(ensureApiSuccess)
            .then(() => onDisconnect?.())
            .catch((error) => setStatusMessage(String(error)))
        }
        onScreenshot={() => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          canvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${protocol}-${sessionId}-${Date.now()}.png`;
            a.click();
            URL.revokeObjectURL(url);
          }, "image/png");
        }}
        onToggleRecording={() => {
          const canvas = canvasRef.current;
          if (!canvas || typeof canvas.captureStream !== "function") return;
          if (isRecording) {
            mediaRecorderRef.current?.stop();
            setIsRecording(false);
            return;
          }
          const recorder = new MediaRecorder(canvas.captureStream(30), {
            mimeType: "video/webm;codecs=vp9,opus",
          });
          recordingChunksRef.current = [];
          recorder.ondataavailable = (event) => {
            if (event.data.size > 0) recordingChunksRef.current.push(event.data);
          };
          recorder.onstop = () => {
            const blob = new Blob(recordingChunksRef.current, {
              type: "video/webm",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${protocol}-${sessionId}-${Date.now()}.webm`;
            a.click();
            URL.revokeObjectURL(url);
            mediaRecorderRef.current = null;
            recordingChunksRef.current = [];
          };
          mediaRecorderRef.current = recorder;
          recorder.start();
          setIsRecording(true);
        }}
      />

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <WorkspaceDesktopViewCanvas
          lowPerfMode={lowPerfMode}
          text={text}
          sessionInteractive={sessionInteractive}
          statusMessage={statusMessage}
          statusFallback={`${snapshot?.transport.viewerAttached ? t("workspaceDesktopView.viewer") : t("workspaceDesktopView.detached")} / ${snapshot?.workerState ?? "--"}`}
          canvasStyle={canvasStyle}
          surfaceRef={surfaceRef}
          canvasRef={canvasRef}
          cursorOverlayRef={cursorOverlayRef}
          cursorCanvasRef={cursorCanvasRef}
          onMouseDown={(event) => {
            surfaceRef.current?.focus();
            queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons(protocol, event.buttons));
          }}
          onMouseMove={(event) => queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons(protocol, event.buttons))}
          onMouseUp={(event) => {
            queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons(protocol, event.buttons));
          }}
          onWheel={(event) => {
            if (!sessionInteractive || !snapshot?.capabilities.pointerInput) return;
            event.preventDefault();
            const point = resolveRemotePoint(event.clientX, event.clientY);
            if (!point) return;
            for (const buttons of createVncWheelButtonPulses(event.deltaY)) {
              void sendDesktopPointer({ sessionId, x: point.x, y: point.y, buttons }).then(ensureApiSuccess);
            }
          }}
          onKeyDown={(event) => {
            if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
            event.preventDefault();
            const key = event.code.startsWith("Key") || event.code.startsWith("Digit") ? event.key : event.code || event.key;
            if (pressedKeysRef.current.has(key)) return;
            pressedKeysRef.current.add(key);
            void sendDesktopKey({ sessionId, key, down: true }).then(ensureApiSuccess);
          }}
          onKeyUp={(event) => {
            if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
            event.preventDefault();
            const key = event.code.startsWith("Key") || event.code.startsWith("Digit") ? event.key : event.code || event.key;
            pressedKeysRef.current.delete(key);
            void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
          }}
        />

        <WorkspaceDesktopSidebar
          isEnglish={isEnglish}
          protocol={protocol}
          snapshot={snapshot}
          clipboardText={clipboardText}
          scaleMode={scaleMode}
          zoomInput={zoomInput}
          targetFpsInput={targetFpsInput}
          bandwidthMode={bandwidthMode}
          bandwidthLimitInput={bandwidthLimitInput}
          viewerStats={viewerStats}
          remoteWidth={remoteWidth}
          remoteHeight={remoteHeight}
          trustedCertificates={trustedCertificates}
          customCas={customCas}
          eventLog={eventLog}
          certificateInputRef={certificateInputRef}
          specialKeys={SPECIAL_KEYS}
          onClipboardTextChange={setClipboardText}
          onScaleModeChange={setScaleMode}
          onZoomInputChange={(value) => setZoomInput(value.replace(/[^\d]/g, ""))}
          onTargetFpsInputChange={(value) => setTargetFpsInput(value.replace(/[^\d]/g, ""))}
          onBandwidthModeChange={setBandwidthMode} onBandwidthLimitInputChange={(value) => setBandwidthLimitInput(value.replace(/[^\d]/g, ""))}
          onPushClipboard={() => void setDesktopClipboard({ sessionId, text: clipboardText }).then(ensureApiSuccess).catch(reportActionError)}
          onApplyTargetFps={() =>
            void setDesktopTargetFps({
              sessionId,
              targetFps: Math.min(60, Math.max(1, Number.parseInt(targetFpsInput, 10) || 30)),
            }).then(ensureApiSuccess).catch(reportActionError)
          }
          onApplyBandwidth={() =>
            void configureDesktopBandwidth({
              sessionId,
              bandwidthMode,
              bandwidthLimitKib:
                bandwidthMode === "manual"
                  ? Math.max(0, Number.parseInt(bandwidthLimitInput, 10) || 0)
                  : 0,
            }).then(ensureApiSuccess).catch(reportActionError)
          }
          onSendKeyCombo={sendKeyCombo}
          onApproveCertificate={() =>
            void approveVncCertificate(sessionId)
              .then(ensureApiSuccess)
              .then(() => listVncCertificates(sessionId).then(ensureApiArray).then(setTrustedCertificates))
              .catch((error) => setStatusMessage(String(error)))
          }
          onImportCustomCa={(file) => void file.arrayBuffer().then((buffer) => {
            const bytes = new Uint8Array(buffer);
            let binary = "";
            for (const value of bytes) binary += String.fromCharCode(value);
            return importVncCustomCa({ sessionId, displayName: file.name, certificateBase64: btoa(binary) });
          }) .then(ensureApiArray).then(setCustomCas).catch((error) => setStatusMessage(String(error)))}
          onRevokeCertificate={(fingerprintSha256) =>
            void revokeVncCertificate({ sessionId, fingerprintSha256 })
              .then(ensureApiSuccess)
              .then(() => listVncCertificates(sessionId).then(ensureApiArray).then(setTrustedCertificates))
              .catch((error) => setStatusMessage(String(error)))
          }
          onRevokeCustomCa={(fingerprintSha256) =>
            void revokeVncCustomCa({ sessionId, fingerprintSha256 })
              .then(ensureApiSuccess)
              .then(() => listVncCustomCas(sessionId).then(ensureApiArray).then(setCustomCas))
              .catch((error) => setStatusMessage(String(error)))
          }
        />
      </div>
    </div>
  );
}
