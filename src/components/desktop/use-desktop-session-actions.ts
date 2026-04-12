"use client";

import { useCallback, useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import { createVncWheelButtonPulses } from "@models/runtime/vnc-pointer";
import type { DesktopPerformanceProfile, DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import {
  resolveDesktopMessage,
  resolveRemoteDesktopPoint,
  type BandwidthMode,
} from "./desktop-session-helpers";
import {
  queueDesktopPointerSend,
  type DesktopPendingPointerPayload,
  type DesktopPointerPayload,
  type DesktopPointerSendMode,
} from "./desktop-session-pointer";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";

type UseDesktopSessionActionsArgs = {
  snapshot: DesktopSessionSnapshot | null;
  sessionInteractive: boolean;
  displayPaused: boolean;
  targetFpsInput: string;
  bandwidthMode: BandwidthMode;
  bandwidthLimitInput: string;
  clipboardText: string;
  pointerEventIntervalMs: number;
  pointerCornerSnapThreshold: number;
  scrollWheelThreshold: number;
  bumpScrollSpeed: number;
  remoteWidth: number;
  remoteHeight: number;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  surfaceRef: React.MutableRefObject<HTMLDivElement | null>;
  pendingPointerRef: React.MutableRefObject<DesktopPendingPointerPayload | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  pointerFlushTimeoutRef: React.MutableRefObject<number | null>;
  lastPointerSentRef: React.MutableRefObject<DesktopPointerPayload | null>;
  pressedKeysRef: React.MutableRefObject<Set<string>>;
  sendCommand: (frame: DesktopSocketClientMessage) => Promise<void>;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
  setProfileState: (value: DesktopPerformanceProfile) => void;
  setStatusMessage: (value: string) => void;
};

export function useDesktopSessionActions({
  snapshot,
  sessionInteractive,
  displayPaused,
  targetFpsInput,
  bandwidthMode,
  bandwidthLimitInput,
  clipboardText,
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
  pressedKeysRef,
  sendCommand,
  onReconnect,
  onDisconnect,
  setProfileState,
  setStatusMessage,
}: UseDesktopSessionActionsArgs) {
  const { t } = useI18n();
  const reportActionError = useCallback(
    (error: unknown) => {
      const rawMessage = error instanceof Error ? error.message : String(error);
      setStatusMessage(resolveDesktopMessage(t, rawMessage));
    },
    [setStatusMessage, t],
  );

  const onProfileChange = useCallback(
    (value: DesktopPerformanceProfile) => {
      setProfileState(value);
      void sendCommand({ type: "session.profile", profile: value }).catch(reportActionError);
    },
    [reportActionError, sendCommand, setProfileState],
  );

  const onRefresh = useCallback(() => {
    void sendCommand({ type: "session.refresh", full: false }).catch(reportActionError);
  }, [reportActionError, sendCommand]);

  const onFullRefresh = useCallback(() => {
    void sendCommand({ type: "session.refresh", full: true }).catch(reportActionError);
  }, [reportActionError, sendCommand]);

  const onTogglePause = useCallback(() => {
    void sendCommand({ type: "session.pause", paused: !displayPaused }).catch(reportActionError);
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
    void sendCommand({ type: "clipboard.set", text: clipboardText }).catch(reportActionError);
  }, [clipboardText, reportActionError, sendCommand]);

  const onApplyTargetFps = useCallback(() => {
      void sendCommand({
      type: "session.targetFps",
        targetFps: Math.min(60, Math.max(1, Number.parseInt(targetFpsInput, 10) || 30)),
      }).catch(reportActionError);
  }, [reportActionError, sendCommand, targetFpsInput]);

  const onApplyBandwidth = useCallback(() => {
      void sendCommand({
      type: "session.bandwidth",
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
