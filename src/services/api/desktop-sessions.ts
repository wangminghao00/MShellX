import { tauriInvoke } from "@services/client/tauri-client";
import type { RuntimeSessionState } from "@models/runtime/runtime-types";
import type {
  VncCursorMode,
  VncLaunchWindowMode,
  VncScalingMode,
} from "@models/connections/connection-types";

export type DesktopProtocol = "rdp" | "vnc";
export type DesktopPerformanceProfile = "lan1080p60" | "qhd60" | "wanBalanced";
export type DesktopWorkerState =
  | "starting"
  | "running"
  | "degraded"
  | "restarting"
  | "stopped"
  | "error";
export type DesktopFailureKind = "auth" | "trust" | "transport" | "protocol";
export type DesktopRecoveryAction =
  | "promptPassword"
  | "approveFingerprint"
  | "importCustomCa"
  | "manualRetry"
  | "none";

export type DesktopRendererInfo = {
  engine: string;
  renderer: string;
  transport: string;
  pixelFormat: string;
  gpuAccelerated: boolean;
  rustZeroCopyPipeline: boolean;
};

export type DesktopTransportStats = {
  queueDepth: number;
  viewerQueueDepth: number;
  droppedFrames: number;
  viewerDroppedFrames: number;
  workerGeneration: number;
  workerId?: string | null;
  workerRuntime?: string | null;
  workerHeartbeatAt?: number | null;
  decodeMsAvg: number;
  uploadMsAvg: number;
  effectiveEncoding?: string | null;
  viewerRendererBackend?: string | null;
  viewerPressureState: "healthy" | "recovering";
  effectiveFps: number;
  restartCount: number;
  backlog: number;
  stallCount: number;
  viewerAttached: boolean;
  routeKind?: string | null;
  routeSwitchCount: number;
  rttMs: number;
  jitterMs: number;
  lossPct: number;
  fecRecoverCount: number;
};

export type DesktopSessionDescriptor = {
  sessionId: string;
  protocol: DesktopProtocol;
  connectionId: string;
  host: string;
  port: number;
  displayName: string;
  vncParams?: Record<string, unknown> | null;
  resolvedVncParams?: Record<string, unknown> | null;
  viewer?: {
    launchWindowMode: VncLaunchWindowMode;
    scalingMode: VncScalingMode;
    scalePercent: number;
    preserveAspectRatio: boolean;
    keyPassthrough: boolean;
    showToolbar: boolean;
    viewOnly: boolean;
    mapClipboard: boolean;
    clientClipboard: boolean;
    serverClipboard: boolean;
    dynamicResolution: boolean;
    acceptBell: boolean;
    hideCloseAlert: boolean;
    passwordStoreOffer: boolean;
    enableChat: boolean;
    enableRemotePrinting: boolean;
    defaultPrinterPreferred: boolean;
    scalePrintOutput: boolean;
    shareFiles: boolean;
    useLegacyFileTransfer: boolean;
    allowRecordingControl: boolean;
    recordAllSessions: boolean;
    recordingFrameRate: number;
    recordingStorageFolder?: string | null;
    fetchDir?: string | null;
    sharedSession: boolean;
    cursorMode: VncCursorMode;
  } | null;
};

export type DesktopCursorMetadata = {
  x: number;
  y: number;
  hotspotX: number;
  hotspotY: number;
  width: number;
  height: number;
  visible: boolean;
};

export type DesktopRouteState = {
  kind?: string | null;
  label?: string | null;
  switchCount: number;
};

export type DesktopChannelState = {
  name: string;
  enabled: boolean;
  ready: boolean;
};

export type DesktopSessionSnapshot = {
  metadata: {
    sessionId: string;
    protocol: DesktopProtocol;
    host: string;
    port: number;
    routeLabel?: string | null;
    width: number;
    height: number;
    fullscreen: boolean;
    displayPaused: boolean;
    targetFps: number;
    bandwidthMode: "auto" | "manual" | "unlimited";
    bandwidthLimitKib: number;
    username?: string | null;
    security?: {
      transport: string;
      securityLabel: string;
      tlsMode?: string | null;
      tlsActive: boolean;
      tlsServerName?: string | null;
      tlsProtocolVersion?: string | null;
      tlsCipherSuite?: string | null;
      tlsValidation?: string | null;
      peerCertificateCount: number;
      peerCertificateFingerprintSha256?: string | null;
    } | null;
    vncParams?: Record<string, unknown> | null;
    resolvedVncParams?: Record<string, unknown> | null;
  };
  state: RuntimeSessionState;
  capabilities: {
    clipboard: boolean;
    remoteResize: boolean;
    viewerScale: boolean;
    pointerInput: boolean;
    keyboardInput: boolean;
    localDriveMapping: boolean;
    smartAcceleration: boolean;
  };
  metrics: {
    startedAt: number;
    connectedAt?: number | null;
    frameCount: number;
    renderBytes: number;
    lastFrameBytes: number;
    averageFrameBytes: number;
    averageFps: number;
    reconnectCount: number;
    errorCount: number;
  };
  profile: DesktopPerformanceProfile;
  renderer: DesktopRendererInfo;
  workerState: DesktopWorkerState;
  transport: DesktopTransportStats;
  negotiatedSecurity?: string | null;
  channelStates: DesktopChannelState[];
  routeState: DesktopRouteState;
  surfaceGeneration: number;
  lastFrameSeq: number;
  lastFrameAt: number;
  lastError?: string | null;
  lastFailureKind?: DesktopFailureKind | null;
  actionRequired?: DesktopRecoveryAction | null;
  clipboardText?: string | null;
};

export type DesktopViewerControlEventV2 = {
  version: number;
  sessionId: string;
  protocol: DesktopProtocol;
  kind:
    | "snapshot"
    | "status"
    | "metrics"
    | "capability"
    | "trust"
    | "clipboard"
    | "bell"
    | "workerState"
    | "cursor";
  state?: RuntimeSessionState | null;
  message?: string | null;
  snapshot?: DesktopSessionSnapshot | null;
  capabilities?: DesktopSessionSnapshot["capabilities"] | null;
  trust?: DesktopSessionSnapshot["metadata"]["security"] | null;
  clipboard?: string | null;
  workerState?: DesktopWorkerState | null;
  renderer?: DesktopRendererInfo | null;
  transport?: DesktopTransportStats | null;
  cursor?: DesktopCursorMetadata | null;
};

export type DesktopFrameRecordV2 =
  | {
      version: 3;
      sequence: number;
      surfaceGeneration: number;
      kind: "surface-reset";
      width: number;
      height: number;
    }
  | {
      version: 3;
      sequence: number;
      surfaceGeneration: number;
      kind: "full-frame";
      width: number;
      height: number;
      rgba: Uint8Array;
    }
  | {
      version: 3;
      sequence: number;
      surfaceGeneration: number;
      kind: "patch-batch";
      surfaceWidth: number;
      surfaceHeight: number;
      patches: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
        rgba: Uint8Array;
      }>;
    }
  | {
      version: 3;
      sequence: number;
      surfaceGeneration: number;
      kind: "cursor-shape";
      x: number;
      y: number;
      hotspotX: number;
      hotspotY: number;
      width: number;
      height: number;
      visible: boolean;
      rgba: Uint8Array;
    };

export type VncTrustedFingerprint = {
  host: string;
  port: number;
  serverName?: string | null;
  fingerprintSha256: string;
  approvedAt: number;
  lastUsedAt: number;
};

export type VncCustomCaCertificate = {
  displayName: string;
  fingerprintSha256: string;
  addedAt: number;
};

export function openDesktopSession(request: {
  connectionId: string;
  protocol: DesktopProtocol;
  passwordOverride?: string | null;
}) {
  return tauriInvoke<DesktopSessionDescriptor>(
    "desktop_sessions_open_connection",
    {
      request,
    },
  );
}

export function closeDesktopSession(sessionId: string) {
  return tauriInvoke("desktop_sessions_close", {
    sessionId,
  });
}

export function sendDesktopPointer(request: {
  sessionId: string;
  x: number;
  y: number;
  buttons: number;
}) {
  return tauriInvoke("desktop_sessions_send_pointer", { request });
}

export function sendDesktopKey(request: { sessionId: string; key: string; down: boolean }) {
  return tauriInvoke("desktop_sessions_send_key", { request });
}

export function setDesktopClipboard(request: { sessionId: string; text: string | null }) {
  return tauriInvoke("desktop_sessions_set_clipboard", { request });
}

export function resizeDesktopSession(request: {
  sessionId: string;
  width: number;
  height: number;
}) {
  return tauriInvoke("desktop_sessions_resize", { request });
}

export function refreshDesktopSession(request: { sessionId: string; full?: boolean }) {
  return tauriInvoke("desktop_sessions_refresh", { request });
}

export function setDesktopFullscreen(request: { sessionId: string; fullscreen: boolean }) {
  return tauriInvoke("desktop_sessions_set_fullscreen", { request });
}

export function setDesktopDisplayPaused(request: { sessionId: string; paused: boolean }) {
  return tauriInvoke("desktop_sessions_set_display_paused", { request });
}

export function setDesktopPerformanceProfile(request: {
  sessionId: string;
  profile: DesktopPerformanceProfile;
}) {
  return tauriInvoke("desktop_sessions_set_profile", { request });
}

export function setDesktopTargetFps(request: { sessionId: string; targetFps: number }) {
  return tauriInvoke("desktop_sessions_set_target_fps", { request });
}

export function configureDesktopBandwidth(request: {
  sessionId: string;
  bandwidthMode: "auto" | "manual" | "unlimited";
  bandwidthLimitKib?: number;
}) {
  return tauriInvoke("desktop_sessions_configure_bandwidth", { request });
}

export function reportDesktopViewerStats(request: {
  sessionId: string;
  queuedRecords: number;
  droppedRecords: number;
}) {
  return tauriInvoke("desktop_sessions_report_viewer_stats", { request });
}

export function getDesktopSessionSnapshot(sessionId: string) {
  return tauriInvoke<DesktopSessionSnapshot>("desktop_sessions_snapshot", { sessionId });
}

export function trustVncFingerprint(sessionId: string) {
  return tauriInvoke("desktop_sessions_trust_vnc_fingerprint", { sessionId });
}

export function listVncFingerprints(sessionId: string) {
  return tauriInvoke<VncTrustedFingerprint[]>(
    "desktop_sessions_list_vnc_fingerprints",
    { sessionId }
  );
}

export function revokeVncFingerprint(request: {
  sessionId: string;
  fingerprintSha256: string;
}) {
  return tauriInvoke("desktop_sessions_revoke_vnc_fingerprint", { request });
}

export function importVncCustomCa(request: {
  sessionId: string;
  displayName: string;
  certificateBase64: string;
}) {
  return tauriInvoke<VncCustomCaCertificate[]>(
    "desktop_sessions_import_vnc_custom_ca",
    { request }
  );
}

export function listVncCustomCas(sessionId: string) {
  return tauriInvoke<VncCustomCaCertificate[]>(
    "desktop_sessions_list_vnc_custom_cas",
    { sessionId }
  );
}

export function revokeVncCustomCa(request: {
  sessionId: string;
  fingerprintSha256: string;
}) {
  return tauriInvoke("desktop_sessions_revoke_vnc_custom_ca", { request });
}

export function reconnectDesktopSession(sessionId: string) {
  return tauriInvoke<DesktopSessionDescriptor>("desktop_sessions_reconnect", {
    request: { sessionId },
  });
}
