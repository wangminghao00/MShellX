"use client";

import { useCallback, useMemo } from "react";
import {
  configureDesktopBandwidth,
  refreshDesktopSession,
  sendDesktopKey,
  sendDesktopPointer,
  setDesktopClipboard,
  setDesktopDisplayPaused,
  setDesktopPerformanceProfile,
  setDesktopTargetFps,
  type DesktopPerformanceProfile,
  type DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import { closeRuntimeSession, reconnectRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { createVncWheelButtonPulses } from "@models/runtime/vnc-pointer";
import { resolveRemoteDesktopPoint, type BandwidthMode } from "./workspace-desktop-view-helpers";
import { queueDesktopPointerSend } from "./workspace-desktop-view-pointer";

type UseWorkspaceDesktopViewActionsArgs = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  snapshot: DesktopSessionSnapshot | null;
  sessionInteractive: boolean;
  displayPaused: boolean;
  isRecording: boolean;
  targetFpsInput: string;
  bandwidthMode: BandwidthMode;
  bandwidthLimitInput: string;
  clipboardText: string;
  remoteWidth: number;
  remoteHeight: number;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  surfaceRef: React.MutableRefObject<HTMLDivElement | null>;
  pendingPointerRef: React.MutableRefObject<{ x: number; y: number; buttons: number } | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  mediaRecorderRef: React.MutableRefObject<MediaRecorder | null>;
  recordingChunksRef: React.MutableRefObject<Blob[]>;
  pressedKeysRef: React.MutableRefObject<Set<string>>;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
  setProfileState: (value: DesktopPerformanceProfile) => void;
  setStatusMessage: (value: string) => void;
  setIsRecording: (value: boolean) => void;
};

export function useWorkspaceDesktopViewActions({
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
}: UseWorkspaceDesktopViewActionsArgs) {
  const reportActionError = useCallback((error: unknown) => {
    setStatusMessage(error instanceof Error ? error.message : String(error));
  }, [setStatusMessage]);

  const onProfileChange = useCallback((value: DesktopPerformanceProfile) => {
    setProfileState(value);
    void setDesktopPerformanceProfile({ sessionId, profile: value })
      .then(ensureApiSuccess)
      .catch(reportActionError);
  }, [reportActionError, sessionId, setProfileState]);

  const onRefresh = useCallback(() => {
    void refreshDesktopSession({ sessionId, full: false })
      .then(ensureApiSuccess)
      .catch(reportActionError);
  }, [reportActionError, sessionId]);

  const onFullRefresh = useCallback(() => {
    void refreshDesktopSession({ sessionId, full: true })
      .then(ensureApiSuccess)
      .catch(reportActionError);
  }, [reportActionError, sessionId]);

  const onTogglePause = useCallback(() => {
    void setDesktopDisplayPaused({ sessionId, paused: !displayPaused })
      .then(ensureApiSuccess)
      .catch(reportActionError);
  }, [displayPaused, reportActionError, sessionId]);

  const onToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement === surfaceRef.current) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void surfaceRef.current?.requestFullscreen().catch(() => undefined);
    }
  }, [surfaceRef]);

  const onReconnectAction = useCallback(() => {
    void reconnectRuntimeSession(sessionId)
      .then(ensureApiSuccess)
      .then(() => onReconnect?.())
      .catch((error) => setStatusMessage(String(error)));
  }, [onReconnect, sessionId, setStatusMessage]);

  const onDisconnectAction = useCallback(() => {
    void closeRuntimeSession(sessionId)
      .then(ensureApiSuccess)
      .then(() => onDisconnect?.())
      .catch((error) => setStatusMessage(String(error)));
  }, [onDisconnect, sessionId, setStatusMessage]);

  const onScreenshot = useCallback(() => {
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
  }, [canvasRef, protocol, sessionId]);

  const onToggleRecording = useCallback(() => {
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
      const blob = new Blob(recordingChunksRef.current, { type: "video/webm" });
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
  }, [canvasRef, isRecording, mediaRecorderRef, protocol, recordingChunksRef, sessionId, setIsRecording]);

  const statusText = useMemo(
    () =>
      !sessionInteractive
        ? "waiting"
        : `${snapshot?.transport.viewerAttached ? "attached" : "detached"} / ${snapshot?.workerState ?? "--"}`,
    [sessionInteractive, snapshot?.transport.viewerAttached, snapshot?.workerState],
  );

  const handlePointerSend = useCallback((clientX: number, clientY: number, buttons: number) => {
    queueDesktopPointerSend({
      sessionInteractive,
      pointerInput: snapshot?.capabilities.pointerInput ?? false,
      canvas: canvasRef.current,
      remoteWidth,
      remoteHeight,
      clientX,
      clientY,
      buttons,
      sessionId,
      pendingPointerRef,
      pointerFlushFrameRef,
    });
  }, [canvasRef, pendingPointerRef, pointerFlushFrameRef, remoteHeight, remoteWidth, sessionId, sessionInteractive, snapshot?.capabilities.pointerInput]);

  const handleWheelSend = useCallback((clientX: number, clientY: number, deltaY: number) => {
    const point = resolveRemoteDesktopPoint({
      canvas: canvasRef.current,
      remoteWidth,
      remoteHeight,
      clientX,
      clientY,
    });
    if (!point) return;
    for (const buttons of createVncWheelButtonPulses(deltaY)) {
      void sendDesktopPointer({ sessionId, x: point.x, y: point.y, buttons }).then(ensureApiSuccess);
    }
  }, [canvasRef, remoteHeight, remoteWidth, sessionId]);

  const handleKeyDownSend = useCallback((key: string) => {
    void sendDesktopKey({ sessionId, key, down: true }).then(ensureApiSuccess);
  }, [sessionId]);

  const handleKeyUpSend = useCallback((key: string) => {
    void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
  }, [sessionId]);

  const onPushClipboard = useCallback(() => {
    void setDesktopClipboard({ sessionId, text: clipboardText })
      .then(ensureApiSuccess)
      .catch(reportActionError);
  }, [clipboardText, reportActionError, sessionId]);

  const onApplyTargetFps = useCallback(() => {
    void setDesktopTargetFps({
      sessionId,
      targetFps: Math.min(60, Math.max(1, Number.parseInt(targetFpsInput, 10) || 30)),
    }).then(ensureApiSuccess).catch(reportActionError);
  }, [reportActionError, sessionId, targetFpsInput]);

  const onApplyBandwidth = useCallback(() => {
    void configureDesktopBandwidth({
      sessionId,
      bandwidthMode,
      bandwidthLimitKib:
        bandwidthMode === "manual"
          ? Math.max(0, Number.parseInt(bandwidthLimitInput, 10) || 0)
          : 0,
    }).then(ensureApiSuccess).catch(reportActionError);
  }, [bandwidthLimitInput, bandwidthMode, reportActionError, sessionId]);

  const releasePressedKeys = useCallback(() => {
    const keys = Array.from(pressedKeysRef.current);
    pressedKeysRef.current.clear();
    for (const key of keys) {
      void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
    }
  }, [pressedKeysRef, sessionId]);

  return {
    reportActionError,
    onProfileChange,
    onRefresh,
    onFullRefresh,
    onTogglePause,
    onToggleFullscreen,
    onReconnectAction,
    onDisconnectAction,
    onScreenshot,
    onToggleRecording,
    statusText,
    handlePointerSend,
    handleWheelSend,
    handleKeyDownSend,
    handleKeyUpSend,
    onPushClipboard,
    onApplyTargetFps,
    onApplyBandwidth,
    releasePressedKeys,
  };
}
