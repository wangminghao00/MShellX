"use client";

import { Channel } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  resolveDesktopPerformanceProfile,
  resolveEffectiveDesktopColorDepth,
  resolveEffectiveDesktopFps,
  resolveEffectiveDesktopQuality,
} from "@models/config";
import { DesktopGlRenderer, DesktopRenderCoordinator, type DesktopCursorShapeRecordV2 } from "@services/runtime/desktop-viewer";
import {
  approveVncCertificate,
  attachDesktopViewer,
  detachDesktopViewer,
  getDesktopSessionSnapshot,
  importVncCustomCa,
  listVncCertificates,
  listVncCustomCas,
  resizeDesktopSession,
  revokeVncCertificate,
  revokeVncCustomCa,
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
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { useConfigStore } from "@stores/config/use-config-store";
import { WorkspaceDesktopSidebar } from "./workspace-desktop-sidebar";
import { useI18n } from "@hooks/app/use-i18n";
import { useWorkspaceDesktopViewActions } from "./use-workspace-desktop-view-actions";
type WorkspaceDesktopViewProps = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  isEnglish: boolean;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
};
import {
  SPECIAL_KEYS,
  drawDesktopCursorShape,
  getWorkspaceDesktopText,
  mergeDesktopSnapshotFields,
  resolveDesktopCanvasStyle,
  syncDesktopCursorOverlay,
  syncDesktopSnapshot,
  syncDesktopViewerStats,
  type BandwidthMode,
  type ScaleMode,
  type ViewerCursorState,
  type ViewerStats,
} from "./workspace-desktop-view-helpers";
import {
  sendDesktopKeyCombo,
} from "./workspace-desktop-view-pointer";
import { WorkspaceDesktopViewSurface } from "./workspace-desktop-view-surface";
import { WorkspaceDesktopViewToolbar } from "./workspace-desktop-view-toolbar";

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
  const text = useMemo(() => getWorkspaceDesktopText(t), [t]);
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
  const [viewerStats, setViewerStats] = useState<ViewerStats>({ droppedRecords: 0, queuedRecords: 0, surface: { width: 0, height: 0 } });
  const [trustedCertificates, setTrustedCertificates] = useState<VncTrustedCertificate[]>([]);
  const [customCas, setCustomCas] = useState<VncCustomCaCertificate[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordinatorRef = useRef<DesktopRenderCoordinator | null>(null);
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
  const snapshotPollIntervalMs = lowPerfMode ? 12000 : 5000;

  const syncSnapshot = (next: DesktopSessionSnapshot) =>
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

  const pushEventLog = (message: string | null | undefined) => {
    if (!message) return;
    setEventLog((current) => [message, ...current].slice(0, 24));
  };

  const syncViewerStatsState = (next: ViewerStats) => {
    setViewerStats((current) => syncDesktopViewerStats(current, next));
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
    setSnapshot((current) => mergeDesktopSnapshotFields(current, event));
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
    const renderer = new DesktopGlRenderer(canvas);
    const coordinator = new DesktopRenderCoordinator(renderer);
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
  }, [protocol, sessionId]);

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
    const onFullscreenChange = () => {
      const next = document.fullscreenElement === surfaceRef.current;
      void setDesktopFullscreen({ sessionId, fullscreen: next }).then(ensureApiSuccess).catch(() => undefined);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [protocol, sessionId, snapshotPollIntervalMs]);

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const canvasStyle = resolveDesktopCanvasStyle(scaleMode, remoteWidth, remoteHeight, zoomInput);

  const sessionInteractive =
    snapshot?.state === "connected" ||
    snapshot?.state === "ready" ||
    snapshot?.state === "degraded";
  const displayPaused = snapshot?.metadata.displayPaused ?? false;
  const {
    onProfileChange,
    onRefresh,
    onFullRefresh,
    onTogglePause,
    onToggleFullscreen,
    onReconnectAction,
    onDisconnectAction,
    onScreenshot,
    onToggleRecording,
    handlePointerSend,
    handleWheelSend,
    handleKeyDownSend,
    handleKeyUpSend,
    onPushClipboard,
    onApplyTargetFps,
    onApplyBandwidth,
    releasePressedKeys,
  } = useWorkspaceDesktopViewActions({
    sessionId,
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
    onReconnect,
    onDisconnect,
    setProfileState,
    setStatusMessage,
    setIsRecording,
  });
  const statusText =
    statusMessage ||
    (!sessionInteractive
      ? text.waiting
      : `${snapshot?.transport.viewerAttached ? t("workspaceDesktopView.viewer") : t("workspaceDesktopView.detached")} / ${snapshot?.workerState ?? "--"}`);

  useEffect(() => {
    window.addEventListener("blur", releasePressedKeys);
    return () => {
      window.removeEventListener("blur", releasePressedKeys);
      releasePressedKeys();
    };
  }, [releasePressedKeys]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <WorkspaceDesktopViewToolbar
        profile={profile}
        text={text}
        t={t}
        sessionId={sessionId}
        protocol={protocol}
        snapshot={snapshot}
        displayPaused={displayPaused}
        isRecording={isRecording}
        onProfileChange={onProfileChange}
        onRefresh={onRefresh}
        onFullRefresh={onFullRefresh}
        onTogglePause={onTogglePause}
        onToggleFullscreen={onToggleFullscreen}
        onReconnect={onReconnectAction}
        onDisconnect={onDisconnectAction}
        onScreenshot={onScreenshot}
        onToggleRecording={onToggleRecording}
      />

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <WorkspaceDesktopViewSurface
          protocol={protocol}
          sessionInteractive={sessionInteractive}
          lowPerfMode={lowPerfMode}
          sessionId={sessionId}
          snapshot={snapshot}
          remoteWidth={remoteWidth}
          remoteHeight={remoteHeight}
          canvasStyle={canvasStyle}
          statusText={statusText}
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
          onPushClipboard={onPushClipboard}
          onApplyTargetFps={onApplyTargetFps}
          onApplyBandwidth={onApplyBandwidth}
          onSendKeyCombo={(keys) => sendDesktopKeyCombo(sessionId, keys)}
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
