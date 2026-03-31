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
      type: "clipboard.set";
      text: string | null;
    }
  | {
      type: "session.refresh";
      full?: boolean;
    }
  | {
      type: "session.resize";
      width: number;
      height: number;
    }
  | {
      type: "session.pause";
      paused: boolean;
    }
  | {
      type: "session.profile";
      profile: DesktopPerformanceProfile;
    }
  | {
      type: "session.targetFps";
      targetFps: number;
    }
  | {
      type: "session.bandwidth";
      bandwidthMode: "auto" | "manual" | "unlimited";
      bandwidthLimitKib?: number;
    }
  | {
      type: "viewer.metrics";
      queuedRecords: number;
      droppedRecords: number;
      rendererBackend?: string;
    }
  | {
      type: "companion.chat.send";
      text: string;
    }
  | {
      type: "companion.files.stage";
      files: Array<{
        name: string;
        size: number;
        mimeType?: string | null;
      }>;
      legacyMode: boolean;
    }
  | {
      type: "companion.files.remove";
      fileId: string;
    }
  | {
      type: "companion.screenshot";
    }
  | {
      type: "companion.print.preview";
    }
  | {
      type: "companion.recording";
      recording: boolean;
    }
  | {
      type: "session.close";
    }
  | {
      type: "ping";
      ts: number;
    };

export type DesktopSocketServerMessage =
  | {
      type: "auth-ok";
      sessionId: string;
    }
  | {
      type: "snapshot";
      snapshot: DesktopSessionSnapshot;
    }
  | {
      type: "delta";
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
  return tauriInvoke<DesktopWebSocketConfig>("desktop_realtime_config", {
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
