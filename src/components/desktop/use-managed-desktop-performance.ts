"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import type {
  DesktopPerformanceProfile,
  DesktopSessionSnapshot,
} from "@services/api/desktop-sessions";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import { resolveDesktopMessage } from "./desktop-session-helpers";

type ViewerStatsSlice = {
  droppedRecords: number;
  queuedRecords: number;
};

type UseManagedDesktopPerformanceArgs = {
  managedPerformance: boolean;
  sessionId: string;
  snapshot: DesktopSessionSnapshot | null;
  viewerStats: ViewerStatsSlice;
  socketState: "connecting" | "open" | "closed";
  sendCommand: (frame: DesktopSocketClientMessage) => Promise<void>;
  setProfileState: (value: DesktopPerformanceProfile) => void;
  setTargetFpsInput: (value: string) => void;
  setStatusMessage: (value: string) => void;
};

export function useManagedDesktopPerformance({
  managedPerformance,
  sessionId,
  snapshot,
  viewerStats,
  socketState,
  sendCommand,
  setProfileState,
  setTargetFpsInput,
  setStatusMessage,
}: UseManagedDesktopPerformanceArgs): boolean {
  const { t } = useI18n();
  const appliedSessionPrefsRef = useRef<string | null>(null);
  const adaptiveStatsRef = useRef({
    overloadHits: 0,
    stableHits: 0,
    lastDropped: 0,
  });
  const [adaptiveDegraded, setAdaptiveDegraded] = useState(false);

  useEffect(() => {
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
      }).catch((error) =>
        setStatusMessage(resolveDesktopMessage(t, String(error))),
      );
    }
    if (shouldApplyTargetFps) {
      void sendCommand({
        type: "session.targetFps",
        targetFps: effectiveDesktopTargetFps,
      }).catch((error) =>
        setStatusMessage(resolveDesktopMessage(t, String(error))),
      );
    }
  }, [
    effectiveDesktopProfile,
    effectiveDesktopTargetFps,
    managedPerformance,
    sendCommand,
    sessionId,
    t,
    setProfileState,
    setStatusMessage,
    setTargetFpsInput,
    snapshot,
    socketState,
  ]);

  return adaptiveDegraded;
}
