import { tauriInvoke } from "@services/client/tauri-client";
import type {
  DesktopPerformanceProfile,
  DesktopSessionSnapshot,
  DesktopViewerControlEventV2,
} from "@services/api/desktop-sessions";

export type DesktopWebSocketConfig = {
  transport: "desktop-websocket-binary";
  url: string;
  token: string;
  windowId: string;
  sessionId: string;
};

export type DesktopSocketClientMessage =
  | {
      type: "auth";
      token: string;
      windowId: string;
      sessionId: string;
    }
  | {
      type: "pointer";
      x: number;
      y: number;
      buttons: number;
    }
  | {
      type: "key";
      key: string;
      down: boolean;
    }
  | {
      type: "clipboard";
      text: string | null;
    }
  | {
      type: "refresh";
      full?: boolean;
    }
  | {
      type: "pause";
      paused: boolean;
    }
  | {
      type: "profile";
      profile: DesktopPerformanceProfile;
    }
  | {
      type: "targetFps";
      targetFps: number;
    }
  | {
      type: "bandwidth";
      bandwidthMode: "auto" | "manual" | "unlimited";
      bandwidthLimitKib?: number;
    }
  | {
      type: "viewerMetrics";
      queuedRecords: number;
      droppedRecords: number;
      rendererBackend?: string;
    }
  | {
      type: "close";
    }
  | {
      type: "ping";
      ts: number;
    };

export type DesktopSocketServerMessage =
  | {
      type: "auth";
      ok: boolean;
      sessionId: string;
    }
  | {
      type: "control";
      event: DesktopViewerControlEventV2;
    }
  | {
      type: "error";
      message: string;
    }
  | {
      type: "pong";
      ts: number;
    };

export type DesktopSocketConnectionState = "connecting" | "open" | "closed";

export function getDesktopRealtimeConfig(sessionId: string) {
  return tauriInvoke<DesktopWebSocketConfig>("desktop_realtime_get_config", {
    sessionId,
  });
}

export function parseDesktopSocketMessage(
  raw: unknown,
): DesktopSocketServerMessage | null {
  if (typeof raw !== "string") {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as DesktopSocketServerMessage;
    if (!parsed || typeof parsed !== "object" || !("type" in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isDesktopSnapshotReady(snapshot: DesktopSessionSnapshot | null) {
  return snapshot?.state === "connected" || snapshot?.state === "ready" || snapshot?.state === "degraded";
}
