"use client";

import { useCallback, useMemo } from "react";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import { createVncWheelButtonPulses } from "@models/runtime/vnc-pointer";
import type { DesktopPerformanceProfile, DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import { resolveRemoteDesktopPoint, type BandwidthMode } from "./desktop-session-helpers";
import {
  queueDesktopPointerSend,
  type DesktopPointerPayload,
  type DesktopPointerSendMode,
} from "./desktop-session-pointer";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";

type UseDesktopSessionActionsArgs = {
  protocol: "vnc" | "rdp";
  snapshot: DesktopSessionSnapshot | null;
  sessionInteractive: boolean;
  displayPaused: boolean;
  isRecording: boolean;
  targetFpsInput: string;
  bandwidthMode: BandwidthMode;
  bandwidthLimitInput: string;
  clipboardText: string;
  recordingFrameRate: number;
  scalePrintOutput: boolean;
  defaultPrinterPreferred: boolean;
  pointerEventIntervalMs: number;
  pointerCornerSnapThreshold: number;
  scrollWheelThreshold: number;
  bumpScrollSpeed: number;
  remoteWidth: number;
  remoteHeight: number;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  surfaceRef: React.MutableRefObject<HTMLDivElement | null>;
  pendingPointerRef: React.MutableRefObject<DesktopPointerPayload | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  pointerFlushTimeoutRef: React.MutableRefObject<number | null>;
  lastPointerSentRef: React.MutableRefObject<DesktopPointerPayload | null>;
  mediaRecorderRef: React.MutableRefObject<MediaRecorder | null>;
  recordingChunksRef: React.MutableRefObject<Blob[]>;
  pressedKeysRef: React.MutableRefObject<Set<string>>;
  sendCommand: (frame: DesktopSocketClientMessage) => Promise<void>;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
  setProfileState: (value: DesktopPerformanceProfile) => void;
  setStatusMessage: (value: string) => void;
  setIsRecording: (value: boolean) => void;
};

export function useDesktopSessionActions({
  protocol,
  snapshot,
  sessionInteractive,
  displayPaused,
  isRecording,
  targetFpsInput,
  bandwidthMode,
  bandwidthLimitInput,
  clipboardText,
  recordingFrameRate,
  scalePrintOutput,
  defaultPrinterPreferred,
  pointerEventIntervalMs,
  pointerCornerSnapThreshold,
  scrollWheelThreshold,
  bumpScrollSpeed,
  remoteWidth,
  remoteHeight,
  canvasRef,
  surfaceRef,
  pendingPointerRef,
  pointerFlushFrameRef,
  pointerFlushTimeoutRef,
  lastPointerSentRef,
  mediaRecorderRef,
  recordingChunksRef,
  pressedKeysRef,
  sendCommand,
  onReconnect,
  onDisconnect,
  setProfileState,
  setStatusMessage,
  setIsRecording,
}: UseDesktopSessionActionsArgs) {
  const reportActionError = useCallback(
    (error: unknown) => {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    },
    [setStatusMessage],
  );

  const onProfileChange = useCallback(
    (value: DesktopPerformanceProfile) => {
      setProfileState(value);
      void sendCommand({ type: "profile", profile: value }).catch(reportActionError);
    },
    [reportActionError, sendCommand, setProfileState],
  );

  const onRefresh = useCallback(() => {
    void sendCommand({ type: "refresh", full: false }).catch(reportActionError);
  }, [reportActionError, sendCommand]);

  const onFullRefresh = useCallback(() => {
    void sendCommand({ type: "refresh", full: true }).catch(reportActionError);
  }, [reportActionError, sendCommand]);

  const onTogglePause = useCallback(() => {
    void sendCommand({ type: "pause", paused: !displayPaused }).catch(reportActionError);
  }, [displayPaused, reportActionError, sendCommand]);

  const onToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement === surfaceRef.current) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void surfaceRef.current?.requestFullscreen().catch(() => undefined);
    }
  }, [surfaceRef]);

  const onReconnectAction = useCallback(() => {
    void onReconnect?.();
  }, [onReconnect]);

  const onDisconnectAction = useCallback(() => {
    void onDisconnect?.();
  }, [onDisconnect]);

  const onScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${protocol}-${Date.now()}.png`;
      anchor.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }, [canvasRef, protocol]);

  const onPrint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const printWindow = window.open("", "_blank", "noopener,noreferrer,width=1080,height=860");
    if (!printWindow) {
      setStatusMessage("Unable to open print preview window.");
      return;
    }
    const imageStyle = scalePrintOutput
      ? "width:100%;height:auto;display:block;"
      : "width:auto;height:auto;max-width:none;display:block;";
    printWindow.document.write(`<!doctype html>
<html>
  <head>
    <title>${protocol.toUpperCase()} Print</title>
    <style>
      :root { color-scheme: light; }
      body { margin: 0; padding: 24px; background: #fff; }
      .frame { display: flex; justify-content: center; align-items: flex-start; }
      img { ${imageStyle} }
      @media print {
        body { padding: 0; }
        .frame { display: block; }
        img { ${scalePrintOutput ? "width:100%;height:auto;" : "width:auto;height:auto;"} }
      }
    </style>
  </head>
  <body>
    <div class="frame">
      <img src="${dataUrl}" alt="${protocol.toUpperCase()} desktop capture" />
    </div>
    <script>
      window.addEventListener("load", () => {
        window.focus();
        window.print();
      });
      window.addEventListener("afterprint", () => window.close());
    </script>
  </body>
</html>`);
    printWindow.document.close();
    setStatusMessage(
      defaultPrinterPreferred
        ? "Print preview opened; the system default printer will be preferred when available."
        : "Print preview opened; choose a printer in the system dialog.",
    );
  }, [canvasRef, defaultPrinterPreferred, protocol, scalePrintOutput, setStatusMessage]);

  const onToggleRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== "function") return;
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const recorder = new MediaRecorder(canvas.captureStream(Math.min(60, Math.max(1, recordingFrameRate))), {
      mimeType: "video/webm;codecs=vp9,opus",
    });
    recordingChunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        recordingChunksRef.current.push(event.data);
      }
    };
    recorder.onstop = () => {
      const blob = new Blob(recordingChunksRef.current, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${protocol}-${Date.now()}.webm`;
      anchor.click();
      URL.revokeObjectURL(url);
      mediaRecorderRef.current = null;
      recordingChunksRef.current = [];
    };
    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
  }, [
    canvasRef,
    isRecording,
    mediaRecorderRef,
    protocol,
    recordingChunksRef,
    recordingFrameRate,
    setIsRecording,
  ]);

  const statusText = useMemo(
    () =>
      !sessionInteractive
        ? "waiting"
        : `${snapshot?.transport.viewerAttached ? "attached" : "detached"} / ${snapshot?.workerState ?? "--"}`,
    [sessionInteractive, snapshot?.transport.viewerAttached, snapshot?.workerState],
  );

  const handlePointerSend = useCallback(
    (
      clientX: number,
      clientY: number,
      buttons: number,
      mode: DesktopPointerSendMode = "move",
    ) => {
      queueDesktopPointerSend({
        sessionInteractive,
        pointerInput: snapshot?.capabilities.pointerInput ?? false,
        canvas: canvasRef.current,
        remoteWidth,
        remoteHeight,
        pointerEventIntervalMs,
        cornerSnapThreshold: pointerCornerSnapThreshold,
        clientX,
        clientY,
        buttons,
        mode,
        sendPointer: (payload) => sendCommand({ type: "pointer", ...payload }),
        pendingPointerRef,
        pointerFlushFrameRef,
        pointerFlushTimeoutRef,
        lastPointerSentRef,
      });
    },
    [
      canvasRef,
      lastPointerSentRef,
      pendingPointerRef,
      pointerFlushFrameRef,
      pointerFlushTimeoutRef,
      remoteHeight,
      remoteWidth,
      pointerCornerSnapThreshold,
      pointerEventIntervalMs,
      sendCommand,
      sessionInteractive,
      snapshot?.capabilities.pointerInput,
    ],
  );

  const handleWheelSend = useCallback(
    (clientX: number, clientY: number, deltaY: number) => {
      const point = resolveRemoteDesktopPoint({
        canvas: canvasRef.current,
        remoteWidth,
        remoteHeight,
        clientX,
        clientY,
      });
      if (!point) return;
      for (const buttons of createVncWheelButtonPulses(deltaY, scrollWheelThreshold, bumpScrollSpeed)) {
        void sendCommand({ type: "pointer", x: point.x, y: point.y, buttons }).catch(
          ignoreDesktopSessionGone,
        );
      }
    },
    [bumpScrollSpeed, canvasRef, remoteHeight, remoteWidth, scrollWheelThreshold, sendCommand],
  );

  const handleKeyDownSend = useCallback((key: string) => {
    void sendCommand({ type: "key", key, down: true }).catch(ignoreDesktopSessionGone);
  }, [sendCommand]);

  const handleKeyUpSend = useCallback((key: string) => {
    void sendCommand({ type: "key", key, down: false }).catch(ignoreDesktopSessionGone);
  }, [sendCommand]);

  const onPushClipboard = useCallback(() => {
    void sendCommand({ type: "clipboard", text: clipboardText }).catch(reportActionError);
  }, [clipboardText, reportActionError, sendCommand]);

  const onApplyTargetFps = useCallback(() => {
    void sendCommand({
      type: "targetFps",
      targetFps: Math.min(60, Math.max(1, Number.parseInt(targetFpsInput, 10) || 30)),
    }).catch(reportActionError);
  }, [reportActionError, sendCommand, targetFpsInput]);

  const onApplyBandwidth = useCallback(() => {
    void sendCommand({
      type: "bandwidth",
      bandwidthMode,
      bandwidthLimitKib:
        bandwidthMode === "manual"
          ? Math.max(0, Number.parseInt(bandwidthLimitInput, 10) || 0)
          : 0,
    }).catch(reportActionError);
  }, [bandwidthLimitInput, bandwidthMode, reportActionError, sendCommand]);

  const releasePressedKeys = useCallback(() => {
    const keys = Array.from(pressedKeysRef.current);
    pressedKeysRef.current.clear();
    for (const key of keys) {
      void sendCommand({ type: "key", key, down: false }).catch(ignoreDesktopSessionGone);
    }
  }, [pressedKeysRef, sendCommand]);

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
    onPrint,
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
