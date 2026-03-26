"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronLeft, LayoutPanelLeft } from "lucide-react";
import type { DesktopSocketClientMessage } from "@services/api/desktop-realtime";
import { getDesktopRealtimeConfig } from "@services/api/desktop-realtime";
import type { DesktopCursorShapeRecordV2 } from "@services/desktop/desktop-gl-renderer";
import {
  VncRendererInitializationError,
  type VncRendererBackendPreference,
  VncStandaloneRenderer,
  VncStandaloneRenderCoordinator,
} from "@services/desktop/vnc-renderer";
import {
  getDesktopSessionSnapshot,
  resizeDesktopSession,
  type DesktopPerformanceProfile,
  type DesktopSessionDescriptor,
  type DesktopSessionSnapshot,
  type DesktopViewerControlEventV2,
} from "@services/api/desktop-sessions";
import { DesktopWebSocketClient } from "@services/client/desktop-websocket-client";
import {
  ensureApiSuccess,
  ensureApiValue,
} from "@services/client/tauri-client";
import { useConfigStore } from "@stores/config/use-config-store";
import { useI18n } from "@hooks/app/use-i18n";
import { useAppDialog } from "@hooks/app/use-app-dialog";
import { cn } from "@utils/cn";
import {
  DesktopSessionSidebar,
  type SessionChatMessage,
  type SessionSharedFile,
} from "./desktop-session-sidebar";
import {
  SPECIAL_KEYS,
  drawDesktopCursorShape,
  getDesktopSessionText,
  mergeDesktopSnapshotFields,
  resolveDesktopCanvasStyle,
  syncDesktopCursorOverlay,
  syncDesktopSnapshot,
  syncDesktopViewerStats,
  type BandwidthMode,
  type ScaleMode,
  type ViewerCursorState,
  type ViewerStats,
} from "./desktop-session-helpers";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";
import {
  clearQueuedDesktopPointerSend,
  sendDesktopKeyCombo,
} from "./desktop-session-pointer";
import { DesktopSessionSurface } from "./desktop-session-surface";
import { DesktopSessionToolbar } from "./desktop-session-toolbar";
import { useDesktopSessionActions } from "./use-desktop-session-actions";
import { applyVncLaunchWindowRouting } from "./vnc-window-routing";

type DesktopSessionViewProps = {
  sessionId: string;
  protocol: "vnc" | "rdp";
  viewerConfig?: DesktopSessionDescriptor["viewer"] | null;
  vncParams?: DesktopSessionDescriptor["vncParams"] | null;
  onReconnect?: () => void | Promise<void>;
  onDisconnect?: () => void | Promise<void>;
};

const SOCKET_RETRY_DELAY_MS = 1200;
const VIEWER_METRICS_DEBOUNCE_MS = 250;

type SecurityNotice = {
  key: string;
  tone: "warning" | "error";
  message: string;
  timeoutMs: number;
};

function readVncBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return fallback;
}

function readVncInteger(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function readVncString(value: unknown, fallback = "") {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed || fallback;
}

function resolveSecurityNotice(params: {
  protocol: "vnc" | "rdp";
  snapshot: DesktopSessionSnapshot | null;
  text: ReturnType<typeof getDesktopSessionText>;
}): SecurityNotice | null {
  const { protocol, snapshot, text } = params;
  if (protocol !== "vnc" || !snapshot?.metadata.security) {
    return null;
  }
  const security = snapshot.metadata.security;
  const vncParams = snapshot.metadata.vncParams ?? {};
  const warnUnencrypted = readVncBoolean(vncParams["WarnUnencrypted"], true);
  const verifyId = readVncInteger(vncParams["VerifyId"], 2);
  const timeoutMs = Math.max(
    0,
    readVncInteger(vncParams["SecurityNotificationTimeout"], 2500),
  );
  const validation = String(security.tlsValidation ?? "").toLowerCase();
  const isApprovedValidation =
    validation.includes("approved") || validation.includes("native-root-store");
  const needsTrustReview =
    validation.includes("unapproved") ||
    validation.includes("revoked") ||
    validation.includes("failed");
  const isUnencrypted =
    !security.tlsActive &&
    !security.transport.toLowerCase().includes("tls") &&
    !security.transport.toLowerCase().includes("rsa-aes");

  if (warnUnencrypted && isUnencrypted) {
    return {
      key: `unencrypted:${snapshot.metadata.sessionId}`,
      tone: "warning",
      message: text.securityAlertUnencrypted,
      timeoutMs,
    };
  }
  if (verifyId >= 2 && needsTrustReview) {
    return {
      key: `identity-strict:${snapshot.metadata.sessionId}:${validation}`,
      tone: "error",
      message: text.securityAlertIdentityStrict,
      timeoutMs,
    };
  }
  if (verifyId >= 1 && validation && !isApprovedValidation) {
    return {
      key: `identity-warn:${snapshot.metadata.sessionId}:${validation}`,
      tone: "warning",
      message: text.securityAlertIdentityWarn,
      timeoutMs,
    };
  }
  return null;
}

export function DesktopSessionView({
  sessionId,
  protocol,
  viewerConfig,
  vncParams,
  onReconnect,
  onDisconnect,
}: DesktopSessionViewProps) {
  const { t } = useI18n();
  const { confirm } = useAppDialog();
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode);
  const text = useMemo(() => getDesktopSessionText(t), [t]);
  const [snapshot, setSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const scaleMode: ScaleMode = viewerConfig?.scalingMode ?? "fit";
  const zoomInput = String(viewerConfig?.scalePercent ?? 125);
  const [, setProfileState] =
    useState<DesktopPerformanceProfile>("wanBalanced");
  const [targetFpsInput, setTargetFpsInput] = useState("30");
  const [bandwidthMode, setBandwidthMode] = useState<BandwidthMode>("auto");
  const [bandwidthLimitInput, setBandwidthLimitInput] = useState("0");
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatMessages, setChatMessages] = useState<SessionChatMessage[]>([]);
  const [sharedFiles, setSharedFiles] = useState<SessionSharedFile[]>([]);
  const [viewerStats, setViewerStats] = useState<ViewerStats>({
    droppedRecords: 0,
    queuedRecords: 0,
    surface: { width: 0, height: 0 },
  });
  const [isRecording, setIsRecording] = useState(false);
  const [socketState, setSocketState] = useState<
    "connecting" | "open" | "closed"
  >("closed");
  const [securityNotice, setSecurityNotice] = useState<SecurityNotice | null>(null);
  const [immersiveSidebarPinned, setImmersiveSidebarPinned] = useState(false);
  const [canvasMountKey, setCanvasMountKey] = useState(0);
  const [rendererBackendPreference, setRendererBackendPreference] =
    useState<VncRendererBackendPreference>("auto");
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordinatorRef = useRef<VncStandaloneRenderCoordinator | null>(null);
  const desktopSocketRef = useRef<DesktopWebSocketClient | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const connectInFlightRef = useRef(false);
  const allowReconnectRef = useRef(true);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const autoRecordingStartedRef = useRef(false);
  const cursorShapeRef = useRef<DesktopCursorShapeRecordV2 | null>(null);
  const cursorStateRef = useRef<ViewerCursorState | null>(null);
  const pendingPointerRef = useRef<{
    x: number;
    y: number;
    buttons: number;
  } | null>(null);
  const pointerFlushFrameRef = useRef<number | null>(null);
  const pointerFlushTimeoutRef = useRef<number | null>(null);
  const lastPointerSentRef = useRef<{
    x: number;
    y: number;
    buttons: number;
  } | null>(null);
  const resizeDebounceRef = useRef<number | null>(null);
  const appliedSessionPrefsRef = useRef<string | null>(null);
  const appliedWindowRouteRef = useRef<string | null>(null);
  const bellAudioContextRef = useRef<AudioContext | null>(null);
  const fullscreenResizeRestoreRef = useRef<{ width: number; height: number } | null>(null);
  const latestSnapshotRef = useRef<DesktopSessionSnapshot | null>(null);
  const adaptiveStatsRef = useRef({
    overloadHits: 0,
    stableHits: 0,
    lastDropped: 0,
  });
  const [adaptiveDegraded, setAdaptiveDegraded] = useState(false);
  const snapshotPollIntervalMs = lowPerfMode ? 12000 : 5000;
  const managedPerformance = protocol === "rdp";
  const preserveAspectRatio = viewerConfig?.preserveAspectRatio ?? true;
  const keyPassthrough = viewerConfig?.keyPassthrough ?? true;
  const showToolbar = viewerConfig?.showToolbar ?? true;
  const hideCloseAlert = viewerConfig?.hideCloseAlert ?? false;
  const recordingControlEnabled = viewerConfig?.allowRecordingControl ?? true;
  const recordAllSessions = viewerConfig?.recordAllSessions ?? false;
  const recordingFrameRate = viewerConfig?.recordingFrameRate ?? 20;
  const printingEnabled = viewerConfig?.enableRemotePrinting ?? false;
  const scalePrintOutput = viewerConfig?.scalePrintOutput ?? true;
  const defaultPrinterPreferred = viewerConfig?.defaultPrinterPreferred ?? true;
  const chatEnabled = viewerConfig?.enableChat ?? false;
  const shareFilesEnabled = viewerConfig?.shareFiles ?? false;
  const legacyFileTransfer = viewerConfig?.useLegacyFileTransfer ?? false;
  const fetchDirHint = viewerConfig?.fetchDir ?? null;
  const clientClipboardEnabled =
    viewerConfig?.clientClipboard ?? (viewerConfig?.mapClipboard ?? false);
  const serverClipboardEnabled =
    viewerConfig?.serverClipboard ?? (viewerConfig?.mapClipboard ?? false);
  const clipboardAvailable = clientClipboardEnabled || serverClipboardEnabled;
  const launchVncParams = vncParams ?? snapshot?.metadata.vncParams ?? null;
  const audioVolume = Math.min(100, Math.max(0, readVncInteger(launchVncParams?.["AudioVolume"], 0)));
  const bumpScrollSpeed = Math.max(1, readVncInteger(launchVncParams?.["BumpScrollSpeed"], 10));
  const emulateMiddleButton = readVncBoolean(launchVncParams?.["Emulate3"], false);
  const fullScreenChangeResolution = readVncBoolean(
    launchVncParams?.["FullScreenChangeResolution"],
    false,
  );
  const menuKey = readVncString(launchVncParams?.["MenuKey"], "F8");
  const pointerCornerSnapThreshold = Math.max(
    0,
    readVncInteger(launchVncParams?.["PointerCornerSnapThreshold"], 30),
  );
  const pointerEventIntervalMs = Math.max(
    0,
    readVncInteger(launchVncParams?.["PointerEventInterval"], 0),
  );
  const scrollWheelThreshold = Math.max(
    1,
    readVncInteger(launchVncParams?.["ScrollWheelThreshold"], 120),
  );
  const sendMediaKeys = readVncBoolean(launchVncParams?.["SendMediaKeys"], true);
  const sendVolumeKeys = readVncBoolean(launchVncParams?.["SendVolumeKeys"], false);
  const specialKeys = useMemo(
    () =>
      menuKey && !SPECIAL_KEYS.some(([, keys]) => keys.length === 1 && keys[0] === menuKey)
        ? [[menuKey, [menuKey]] as [string, string[]], ...SPECIAL_KEYS]
        : SPECIAL_KEYS,
    [menuKey],
  );

  const playBellTone = useCallback(() => {
    if (audioVolume <= 0 || typeof window === "undefined") {
      return;
    }
    const AudioContextCtor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      return;
    }
    const context = bellAudioContextRef.current ?? new AudioContextCtor();
    bellAudioContextRef.current = context;
    if (context.state === "suspended") {
      void context.resume().catch(() => undefined);
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.value = Math.min(1, Math.max(0, audioVolume / 100));
    oscillator.connect(gain);
    gain.connect(context.destination);
    const now = context.currentTime;
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    oscillator.start(now);
    oscillator.stop(now + 0.2);
  }, [audioVolume]);

  const syncSnapshot = useCallback((next: DesktopSessionSnapshot) => {
    latestSnapshotRef.current = next;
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
  }, []);

  const pushEventLog = useCallback((message: string | null | undefined) => {
    if (!message) {
      return;
    }
    setEventLog((current) => [message, ...current].slice(0, 24));
  }, []);

  const onSendChatMessage = useCallback(() => {
    const textValue = chatDraft.trim();
    if (!textValue) {
      return;
    }
    setChatMessages((current) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        text: textValue,
        createdAt: Date.now(),
      },
      ...current,
    ]);
    setChatDraft("");
  }, [chatDraft]);

  const onStageFiles = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    const nextFiles = Array.from(files).map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      type: file.type,
    }));
    setSharedFiles((current) =>
      legacyFileTransfer ? [...nextFiles.slice(0, 1), ...current] : [...nextFiles, ...current],
    );
  }, [legacyFileTransfer]);

  const onRemoveSharedFile = useCallback((id: string) => {
    setSharedFiles((current) => current.filter((file) => file.id !== id));
  }, []);

  const syncViewerStatsState = useCallback((next: ViewerStats) => {
    setViewerStats((current) => syncDesktopViewerStats(current, next));
  }, []);

  const mergeSnapshotFields = useCallback(
    (event: DesktopViewerControlEventV2) => {
      setSnapshot((current) => mergeDesktopSnapshotFields(current, event));
    },
    [],
  );

  const syncCursorOverlay = useCallback(() => {
    syncDesktopCursorOverlay({
      surface: surfaceRef.current,
      canvas: canvasRef.current,
      overlay: cursorOverlayRef.current,
      cursorCanvas: cursorCanvasRef.current,
      cursor: cursorStateRef.current,
      cursorShape: cursorShapeRef.current,
    });
  }, []);

  const drawCursorShape = useCallback(
    (cursor: DesktopCursorShapeRecordV2 | null) => {
      drawDesktopCursorShape(cursorCanvasRef.current, cursor);
    },
    [],
  );

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const confirmDisconnectIfNeeded = useCallback(async () => {
    if (protocol !== "vnc" || hideCloseAlert) {
      return true;
    }
    return confirm({
      title: "Close VNC Session",
      message: "Disconnect this VNC session and close the viewer window?",
      confirmText: "Disconnect",
      cancelText: "Cancel",
    });
  }, [confirm, hideCloseAlert, protocol]);

  const sendCommand = useCallback(async (frame: DesktopSocketClientMessage) => {
    const client = desktopSocketRef.current;
    if (!client || client.getState() !== "open") {
      throw new Error("Desktop websocket is not connected");
    }
    await client.send(frame);
  }, []);

  const handleReconnectSession = useCallback(() => {
    allowReconnectRef.current = false;
    clearReconnectTimer();
    desktopSocketRef.current?.close();
    void onReconnect?.();
  }, [clearReconnectTimer, onReconnect]);

  const handleDisconnectSession = useCallback(() => {
    allowReconnectRef.current = false;
    clearReconnectTimer();
    void (async () => {
      const confirmed = await confirmDisconnectIfNeeded();
      if (!confirmed) {
        allowReconnectRef.current = true;
        return;
      }
      try {
        await sendCommand({ type: "close" });
      } catch {
        // Ignore close failures during shutdown.
      }
      await onDisconnect?.();
    })();
  }, [clearReconnectTimer, confirmDisconnectIfNeeded, onDisconnect, sendCommand]);

  const toggleViewerMenu = useCallback(() => {
    setImmersiveSidebarPinned((current) => {
      const next = !current;
      setStatusMessage(
        next
          ? `VNC viewer menu opened with ${menuKey}.`
          : `VNC viewer menu hidden with ${menuKey}.`,
      );
      return next;
    });
  }, [menuKey]);

  useEffect(() => {
    void getDesktopSessionSnapshot(sessionId)
      .then(ensureApiValue)
      .then(syncSnapshot)
      .catch(() => undefined);
  }, [sessionId, syncSnapshot]);

  useEffect(() => {
    latestSnapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    if (
      protocol !== "vnc" ||
      !viewerConfig ||
      !launchVncParams ||
      appliedWindowRouteRef.current === sessionId
    ) {
      return;
    }

    let cancelled = false;
    appliedWindowRouteRef.current = sessionId;

    void applyVncLaunchWindowRouting({
      viewerConfig,
      vncParams: launchVncParams,
    })
      .then((note) => {
        if (!cancelled && note) {
          setStatusMessage((current) => current || note);
        }
      })
      .catch(() => {
        if (!cancelled) {
          appliedWindowRouteRef.current = null;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [launchVncParams, protocol, sessionId, viewerConfig]);

  useEffect(() => {
    if (protocol !== "vnc" || !fullScreenChangeResolution) {
      return;
    }

    const resizeToSurface = () => {
      const surface = surfaceRef.current;
      if (!surface) {
        return;
      }
      const rect = surface.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (width <= 0 || height <= 0) {
        return;
      }
      if (!fullscreenResizeRestoreRef.current && latestSnapshotRef.current) {
        fullscreenResizeRestoreRef.current = {
          width: latestSnapshotRef.current.metadata.width,
          height: latestSnapshotRef.current.metadata.height,
        };
      }
      void resizeDesktopSession({ sessionId, width, height }).catch(() => undefined);
    };

    const scheduleResizeToSurface = () => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resizeToSurface);
      });
    };

    if (viewerConfig?.launchWindowMode === "maximized") {
      scheduleResizeToSurface();
    }

    const handleFullscreenChange = () => {
      if (document.fullscreenElement === surfaceRef.current) {
        scheduleResizeToSurface();
        return;
      }
      const restore = fullscreenResizeRestoreRef.current;
      fullscreenResizeRestoreRef.current = null;
      if (!restore) {
        return;
      }
      void resizeDesktopSession({
        sessionId,
        width: restore.width,
        height: restore.height,
      }).catch(() => undefined);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [
    fullScreenChangeResolution,
    protocol,
    sessionId,
    viewerConfig?.launchWindowMode,
  ]);

  useEffect(() => {
    allowReconnectRef.current = true;
    clearReconnectTimer();
    connectInFlightRef.current = false;
    autoRecordingStartedRef.current = false;

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let coordinator: VncStandaloneRenderCoordinator | null = null;
    try {
      const renderer = new VncStandaloneRenderer(canvas, {
        backendPreference: rendererBackendPreference,
      });
      coordinator = new VncStandaloneRenderCoordinator(renderer, () => {
        const recoveryMessage =
          "Desktop viewer backlog overflowed; requesting a full refresh to recover the framebuffer.";
        queueMicrotask(() => {
          setStatusMessage(recoveryMessage);
          pushEventLog(recoveryMessage);
        });
        void sendCommand({ type: "refresh", full: true }).catch(() => undefined);
      });
    } catch (error) {
      if (
        error instanceof VncRendererInitializationError &&
        error.retryWithFreshCanvas &&
        rendererBackendPreference !== error.preferredBackend
      ) {
        const fallbackMessage =
          "WebGL2 initialization failed; switching VNC viewer to Canvas2D fallback.";
        queueMicrotask(() => {
          setStatusMessage(fallbackMessage);
          pushEventLog(fallbackMessage);
          setRendererBackendPreference(error.preferredBackend);
          setCanvasMountKey((current) => current + 1);
        });
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      queueMicrotask(() => {
        setStatusMessage(message);
      });
      return;
    }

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

    let disposed = false;

    const client = new DesktopWebSocketClient({
      onStateChange: (state) => {
        if (disposed) {
          return;
        }
        setSocketState(state);
        if (state === "open") {
          clearReconnectTimer();
          setStatusMessage("");
          return;
        }
        if (!allowReconnectRef.current) {
          return;
        }
        clearReconnectTimer();
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          void connectDesktopSocket();
        }, SOCKET_RETRY_DELAY_MS);
      },
      onControlEvent: (message) => {
        if (disposed) {
          return;
        }
        const event = message.event;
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
        if (event.kind === "bell") {
          if (!event.message) {
            pushEventLog("Remote desktop bell");
          }
          playBellTone();
        }
      },
      onBinaryFrame: (payload) => {
        if (disposed || !coordinator) {
          return;
        }
        coordinator.enqueueBytes(payload);
        syncViewerStatsState(coordinator.getStats());
      },
      onError: (message) => {
        if (disposed) {
          return;
        }
        setStatusMessage(message);
        pushEventLog(message);
      },
    });
    desktopSocketRef.current = client;

    const connectDesktopSocket = async () => {
      if (disposed || connectInFlightRef.current) {
        return;
      }
      connectInFlightRef.current = true;
      try {
        const config = ensureApiValue(
          await getDesktopRealtimeConfig(sessionId),
        );
        if (disposed) {
          return;
        }
        await client.connect(config);
      } catch (error) {
        if (disposed) {
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setStatusMessage(message);
        pushEventLog(message);
        if (allowReconnectRef.current) {
          clearReconnectTimer();
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            void connectDesktopSocket();
          }, SOCKET_RETRY_DELAY_MS);
        }
      } finally {
        connectInFlightRef.current = false;
      }
    };

    void connectDesktopSocket();

    return () => {
      disposed = true;
      allowReconnectRef.current = false;
      clearReconnectTimer();
      connectInFlightRef.current = false;
      desktopSocketRef.current = null;
      client.close();
      clearQueuedDesktopPointerSend({
        pendingPointerRef,
        pointerFlushFrameRef,
        pointerFlushTimeoutRef,
        lastPointerSentRef,
      });
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
      cursorShapeRef.current = null;
      cursorStateRef.current = null;
      drawCursorShape(null);
      syncCursorOverlay();
      coordinator.destroy();
      coordinatorRef.current = null;
    };
  }, [
    clearReconnectTimer,
    drawCursorShape,
    mergeSnapshotFields,
    playBellTone,
    rendererBackendPreference,
    pushEventLog,
    sendCommand,
    sessionId,
    syncCursorOverlay,
    syncSnapshot,
    syncViewerStatsState,
    canvasMountKey,
  ]);

  useEffect(() => {
    if (socketState !== "open") {
      return;
    }
    void sendCommand({ type: "pause", paused: false }).catch(() => undefined);
  }, [sendCommand, socketState]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      void getDesktopSessionSnapshot(sessionId)
        .then(ensureApiValue)
        .then((next) => {
          syncSnapshot(next);
          if (coordinatorRef.current) {
            syncViewerStatsState(coordinatorRef.current.getStats());
          }
        })
        .catch(() => undefined);
    }, snapshotPollIntervalMs);
    return () => window.clearInterval(poll);
  }, [
    sessionId,
    snapshotPollIntervalMs,
    syncSnapshot,
    syncViewerStatsState,
  ]);

  useEffect(() => {
    if (socketState !== "open") {
      return;
    }
    const timer = window.setTimeout(() => {
      void sendCommand({
        type: "viewerMetrics",
        queuedRecords: viewerStats.queuedRecords,
        droppedRecords: viewerStats.droppedRecords,
      }).catch(ignoreDesktopSessionGone);
    }, VIEWER_METRICS_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    sendCommand,
    socketState,
    viewerStats.droppedRecords,
    viewerStats.queuedRecords,
  ]);

  useEffect(() => {
    if (!managedPerformance) {
      adaptiveStatsRef.current = { overloadHits: 0, stableHits: 0, lastDropped: 0 };
      appliedSessionPrefsRef.current = null;
      queueMicrotask(() => {
        setAdaptiveDegraded(false);
      });
      return;
    }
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
  const desiredDesktopFps = snapshot?.metadata.targetFps ?? (lowPerfMode ? 24 : 30);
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

    appliedSessionPrefsRef.current = nextKey;
    queueMicrotask(() => {
      setProfileState(effectiveDesktopProfile);
      setTargetFpsInput(String(effectiveDesktopTargetFps));
    });
    void sendCommand({
      type: "profile",
      profile: effectiveDesktopProfile,
    }).catch((error) => setStatusMessage(String(error)));
    void sendCommand({
      type: "targetFps",
      targetFps: effectiveDesktopTargetFps,
    }).catch((error) => setStatusMessage(String(error)));
  }, [
    effectiveDesktopProfile,
    effectiveDesktopTargetFps,
    managedPerformance,
    sendCommand,
    sessionId,
    snapshot,
    socketState,
  ]);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      syncCursorOverlay();
      if (
        !entry ||
        !snapshot?.capabilities.remoteResize ||
        (snapshot.state !== "connected" &&
          snapshot.state !== "ready" &&
          snapshot.state !== "degraded")
      ) {
        return;
      }
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
      }
      resizeDebounceRef.current = window.setTimeout(() => {
        resizeDebounceRef.current = null;
        void resizeDesktopSession({
          sessionId,
          width: Math.max(640, Math.round(entry.contentRect.width)),
          height: Math.max(420, Math.round(entry.contentRect.height)),
        })
          .then(ensureApiSuccess)
          .catch(() => undefined);
      }, 200);
    });
    if (surfaceRef.current) {
      observer.observe(surfaceRef.current);
    }
    return () => {
      observer.disconnect();
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
    };
  }, [sessionId, snapshot?.capabilities.remoteResize, snapshot?.state, syncCursorOverlay]);

  useEffect(() => {
    syncCursorOverlay();
  });

  useEffect(() => {
    coordinatorRef.current?.setImageSmoothing(scaleMode !== "actual");
  }, [scaleMode]);

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const baseCanvasStyle = resolveDesktopCanvasStyle(
    scaleMode,
    remoteWidth,
    remoteHeight,
    zoomInput,
    preserveAspectRatio,
  );
  const immersiveCanvasStyle: CSSProperties =
    protocol === "vnc" && scaleMode === "fill"
      ? {
          width: "100%",
          height: "100%",
          objectFit: preserveAspectRatio ? "cover" : "fill",
        }
      : baseCanvasStyle;

  const sessionInteractive =
    snapshot?.state === "connected" ||
    snapshot?.state === "ready" ||
    snapshot?.state === "degraded";
  const displayPaused = snapshot?.metadata.displayPaused ?? false;
  const {
    onRefresh,
    onFullRefresh,
    onTogglePause,
    onReconnectAction,
    onDisconnectAction,
    onScreenshot,
    onPrint,
    onToggleRecording,
    handlePointerSend,
    handleWheelSend,
    handleKeyDownSend,
    handleKeyUpSend,
    onPushClipboard,
    releasePressedKeys,
  } = useDesktopSessionActions({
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
    onReconnect: handleReconnectSession,
    onDisconnect: handleDisconnectSession,
    setProfileState,
    setStatusMessage,
    setIsRecording,
  });

  const nextSecurityNotice = useMemo(
    () => resolveSecurityNotice({ protocol, snapshot, text }),
    [protocol, snapshot, text],
  );

  useEffect(() => {
    if (!nextSecurityNotice) {
      setSecurityNotice(null);
      return;
    }
    setSecurityNotice(nextSecurityNotice);
    if (nextSecurityNotice.timeoutMs <= 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSecurityNotice((current) =>
        current?.key === nextSecurityNotice.key ? null : current,
      );
    }, nextSecurityNotice.timeoutMs);
    return () => window.clearTimeout(timer);
  }, [nextSecurityNotice]);

  useEffect(() => {
    if (!recordAllSessions || isRecording || autoRecordingStartedRef.current) {
      return;
    }
    if (!sessionInteractive || !canvasRef.current) {
      return;
    }
    autoRecordingStartedRef.current = true;
    onToggleRecording();
  }, [isRecording, onToggleRecording, recordAllSessions, sessionInteractive]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      void bellAudioContextRef.current?.close().catch(() => undefined);
      bellAudioContextRef.current = null;
    };
  }, []);
  const viewerOnline = socketState === "open" || Boolean(snapshot?.transport.viewerAttached);
  const statusText =
    statusMessage ||
    (!sessionInteractive
      ? text.waiting
      : `${viewerOnline ? t("desktopSessionView.viewer") : t("desktopSessionView.detached")} / ${snapshot?.workerState ?? "--"}`);

  useEffect(() => {
    window.addEventListener("blur", releasePressedKeys);
    return () => {
      window.removeEventListener("blur", releasePressedKeys);
      releasePressedKeys();
    };
  }, [releasePressedKeys]);

  const onSendKeyCombo = useCallback(
    (keys: string[]) => {
      sendDesktopKeyCombo(keys, ({ key, down }) =>
        sendCommand({ type: "key", key, down }),
      );
    },
    [sendCommand],
  );
  const floatingToolbar = protocol === "vnc" && showToolbar;
  const immersiveLayout = protocol === "vnc";

  return (
    <div
      className={`relative flex h-full min-h-0 flex-col ${
        floatingToolbar ? "" : "gap-4"
      } ${immersiveLayout ? "overflow-hidden bg-black" : ""}`}
    >
      {floatingToolbar ? (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={isRecording}
          recordingControlEnabled={recordingControlEnabled}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onPrint={onPrint}
          printingEnabled={printingEnabled}
          onToggleRecording={onToggleRecording}
          floating
          className="absolute inset-x-0 top-1 z-30 flex justify-center pt-1"
        />
      ) : (
        <DesktopSessionToolbar
          text={text}
          displayPaused={displayPaused}
          isRecording={isRecording}
          recordingControlEnabled={recordingControlEnabled}
          eventLog={eventLog}
          onRefresh={onRefresh}
          onFullRefresh={onFullRefresh}
          onTogglePause={onTogglePause}
          onReconnect={onReconnectAction}
          onDisconnect={onDisconnectAction}
          onScreenshot={onScreenshot}
          onPrint={onPrint}
          printingEnabled={printingEnabled}
          onToggleRecording={onToggleRecording}
        />
      )}

      {securityNotice ? (
        <div className="pointer-events-none absolute left-4 right-4 top-12 z-20 flex justify-center">
          <div
            className={`pointer-events-auto max-w-3xl rounded-2xl border px-4 py-3 text-sm shadow-[0_18px_42px_color-mix(in_srgb,black_28%,transparent)] backdrop-blur-md ${
              securityNotice.tone === "error"
                ? "border-[color:color-mix(in_srgb,var(--theme-error)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-error)_18%,black_82%)] text-white"
                : "border-[color:color-mix(in_srgb,#f5c96a_55%,transparent)] bg-[color:color-mix(in_srgb,#f5c96a_16%,black_84%)] text-white"
            }`}
          >
            {securityNotice.message}
          </div>
        </div>
      ) : null}

      {immersiveLayout ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            lowPerfMode={lowPerfMode}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={immersiveCanvasStyle}
            canvasKey={canvasMountKey}
            statusText={statusText}
            keyPassthrough={keyPassthrough}
            emulateMiddleButton={emulateMiddleButton}
            sendMediaKeys={sendMediaKeys}
            sendVolumeKeys={sendVolumeKeys}
            menuKey={menuKey}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
            onMenuKey={toggleViewerMenu}
            immersive
          />

          <div className={cn(
            "group pointer-events-auto absolute right-3 top-3 bottom-3 z-20 flex items-stretch justify-end transition-[width] duration-200 ease-out",
            immersiveSidebarPinned
              ? "w-[min(26rem,38vw)]"
              : "w-12 hover:w-[min(26rem,38vw)] focus-within:w-[min(26rem,38vw)]",
          )}>
            <div className={cn(
              "min-w-0 flex-1 transition-all duration-200 ease-out",
              immersiveSidebarPinned
                ? "translate-x-0 opacity-100"
                : "translate-x-4 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100",
            )}>
              <DesktopSessionSidebar
                snapshot={snapshot}
                clipboardText={clipboardText}
                clipboardEditable={clientClipboardEnabled}
                clipboardPushEnabled={clientClipboardEnabled && clipboardAvailable}
                keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
                chatEnabled={chatEnabled}
                chatDraft={chatDraft}
                chatMessages={chatMessages}
                shareFilesEnabled={shareFilesEnabled}
                legacyFileTransfer={legacyFileTransfer}
                fetchDirHint={fetchDirHint}
                sharedFiles={sharedFiles}
                viewerStats={viewerStats}
                remoteWidth={remoteWidth}
                remoteHeight={remoteHeight}
                specialKeys={specialKeys}
                onClipboardTextChange={setClipboardText}
                onPushClipboard={onPushClipboard}
                onChatDraftChange={setChatDraft}
                onSendChatMessage={onSendChatMessage}
                onStageFiles={onStageFiles}
                onRemoveSharedFile={onRemoveSharedFile}
                onSendKeyCombo={onSendKeyCombo}
                variant="singleCard"
                className="h-full"
              />
            </div>
            <div className="ml-2 flex w-12 shrink-0 items-center justify-center">
              <button
                type="button"
                onClick={toggleViewerMenu}
                title={`Viewer menu (${menuKey})`}
                className="flex h-28 w-12 items-center justify-center rounded-full border border-[color:var(--theme-border-primary)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_84%,transparent)] text-[color:var(--theme-text-secondary)] shadow-[0_14px_32px_color-mix(in_srgb,black_18%,transparent)] backdrop-blur-md transition-colors duration-200 group-hover:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)] group-focus-within:bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_92%,transparent)]"
              >
                <div className="flex flex-col items-center gap-2">
                  <LayoutPanelLeft className="h-4 w-4" />
                  <ChevronLeft className={cn(
                    "h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 group-focus-within:-translate-x-0.5",
                    immersiveSidebarPinned ? "rotate-180" : "",
                  )} />
                </div>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <DesktopSessionSurface
            protocol={protocol}
            sessionInteractive={sessionInteractive}
            lowPerfMode={lowPerfMode}
            sessionId={sessionId}
            snapshot={snapshot}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            canvasStyle={baseCanvasStyle}
            canvasKey={canvasMountKey}
            statusText={statusText}
            keyPassthrough={keyPassthrough}
            emulateMiddleButton={emulateMiddleButton}
            sendMediaKeys={sendMediaKeys}
            sendVolumeKeys={sendVolumeKeys}
            menuKey={menuKey}
            surfaceRef={surfaceRef}
            canvasRef={canvasRef}
            cursorOverlayRef={cursorOverlayRef}
            cursorCanvasRef={cursorCanvasRef}
            pressedKeysRef={pressedKeysRef}
            onPointerSend={handlePointerSend}
            onWheelSend={handleWheelSend}
            onKeyDownSend={handleKeyDownSend}
            onKeyUpSend={handleKeyUpSend}
            onMenuKey={toggleViewerMenu}
          />

          <DesktopSessionSidebar
            snapshot={snapshot}
            clipboardText={clipboardText}
            clipboardEditable={clientClipboardEnabled}
            clipboardPushEnabled={clientClipboardEnabled && clipboardAvailable}
            keyboardEnabled={snapshot?.capabilities.keyboardInput ?? false}
            chatEnabled={chatEnabled}
            chatDraft={chatDraft}
            chatMessages={chatMessages}
            shareFilesEnabled={shareFilesEnabled}
            legacyFileTransfer={legacyFileTransfer}
            fetchDirHint={fetchDirHint}
            sharedFiles={sharedFiles}
            viewerStats={viewerStats}
            remoteWidth={remoteWidth}
            remoteHeight={remoteHeight}
            specialKeys={specialKeys}
            onClipboardTextChange={setClipboardText}
            onPushClipboard={onPushClipboard}
            onChatDraftChange={setChatDraft}
            onSendChatMessage={onSendChatMessage}
            onStageFiles={onStageFiles}
            onRemoveSharedFile={onRemoveSharedFile}
            onSendKeyCombo={onSendKeyCombo}
          />
        </div>
      )}
    </div>
  );
}
