"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DesktopSessionSnapshot } from "@services/api/desktop-sessions";

type FrameSample = {
  at: number;
  seq: number;
};

const ROLLING_FPS_WINDOW_MS = 1000;
const ROLLING_FPS_RETENTION_MS = 3000;
const ROLLING_FPS_TICK_MS = 250;

function isHealthyIdleCandidate(snapshot: DesktopSessionSnapshot | null) {
  if (!snapshot) {
    return false;
  }
  if (
    snapshot.state !== "ready" &&
    snapshot.state !== "connected" &&
    snapshot.state !== "degraded"
  ) {
    return false;
  }
  return (
    (snapshot.transport.queueDepth ?? 0) === 0 &&
    (snapshot.transport.backlog ?? 0) === 0 &&
    (snapshot.transport.viewerQueueDepth ?? 0) === 0
  );
}

function pruneSamples(samples: FrameSample[], now: number) {
  const cutoff = now - ROLLING_FPS_RETENTION_MS;
  return samples.filter((sample) => sample.at >= cutoff);
}

function computeRollingFps(samples: FrameSample[], now: number) {
  if (samples.length < 2) {
    return 0;
  }
  const windowStart = now - ROLLING_FPS_WINDOW_MS;
  const relevant = samples.filter((sample) => sample.at >= windowStart);
  const baseline = relevant.length > 0 ? relevant[0] : samples[samples.length - 2] ?? samples[0];
  const latest = samples[samples.length - 1];
  if (!baseline || !latest || latest.seq <= baseline.seq || latest.at <= baseline.at) {
    return 0;
  }
  const elapsedSeconds = (latest.at - baseline.at) / 1000;
  if (elapsedSeconds <= 0) {
    return 0;
  }
  return (latest.seq - baseline.seq) / elapsedSeconds;
}

export function useRollingFrameRate(snapshot: DesktopSessionSnapshot | null) {
  const samplesRef = useRef<FrameSample[]>([]);
  const lastObservedRef = useRef<FrameSample | null>(null);
  const [rollingFps, setRollingFps] = useState(0);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const nextSample =
      snapshot?.lastFrameSeq && snapshot?.lastFrameAt
        ? {
            seq: snapshot.lastFrameSeq,
            at: snapshot.lastFrameAt,
          }
        : null;

    if (!nextSample) {
      if (!snapshot) {
        samplesRef.current = [];
        lastObservedRef.current = null;
      }
      return;
    }

    const previous = lastObservedRef.current;
    if (previous?.seq === nextSample.seq && previous.at === nextSample.at) {
      return;
    }

    lastObservedRef.current = nextSample;
    const now = Date.now();
    samplesRef.current = pruneSamples([...samplesRef.current, nextSample], now);
  }, [snapshot?.lastFrameAt, snapshot?.lastFrameSeq, snapshot]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      samplesRef.current = pruneSamples(samplesRef.current, now);
      setNowMs(now);
      setRollingFps(computeRollingFps(samplesRef.current, now));
    }, ROLLING_FPS_TICK_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const idle = useMemo(() => {
    if (!snapshot?.lastFrameAt || !isHealthyIdleCandidate(snapshot)) {
      return false;
    }
    return nowMs - snapshot.lastFrameAt > ROLLING_FPS_WINDOW_MS;
  }, [nowMs, snapshot]);

  return {
    rollingFps,
    idle,
  };
}
