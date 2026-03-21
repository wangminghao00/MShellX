"use client";

import { Channel } from "@tauri-apps/api/core";
import { Camera, Expand, Pause, Play, RefreshCcw, RotateCcw, Video } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";
import { useConfigStore } from "@stores/config/use-config-store";
import { createVncWheelButtonPulses, mapDesktopPointerButtons } from "@models/runtime/vnc-pointer";
import { resolveVncOptionValue } from "@models/connections/vnc-expert-catalog";
import { getConnection } from "@services/api/connections";
import {
  attachDesktopViewer,
  detachDesktopViewer,
  getDesktopSessionSnapshot,
  reconnectDesktopSession,
  refreshDesktopSession,
  sendDesktopKey,
  sendDesktopPointer,
  setDesktopClipboard,
  setDesktopDisplayPaused,
  setDesktopFullscreen,
  type DesktopSessionSnapshot,
  type DesktopViewerControlEventV2,
} from "@services/api/desktop-sessions";
import { closeRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  VncStandaloneRenderCoordinator,
  VncStandaloneRenderer,
} from "@services/runtime/vnc-standalone-renderer";

type ScaleMode = "fit" | "fill" | "actual" | "custom";
type ViewerCursorState = NonNullable<DesktopViewerControlEventV2["cursor"]>;

type VncStandaloneSessionViewProps = {
  sessionId: string;
  connectionId?: string | null;
  isEnglish: boolean;
  onSessionClosed?: () => void;
};

export function VncStandaloneSessionView({
  sessionId,
  connectionId,
  isEnglish,
  onSessionClosed,
}: VncStandaloneSessionViewProps) {
  const vncAppPreferences = useConfigStore((state) => state.config.vncAppPreferences);
  const lowPerfMode = useConfigStore((state) => state.config.lowPerfMode === true);
  const text = useMemo(
    () =>
      isEnglish
        ? {
            reconnect: "Reconnect",
            disconnect: "Disconnect",
            refresh: "Refresh",
            fullRefresh: "Full Refresh",
            pause: "Pause",
            resume: "Resume",
            fullscreen: "Fullscreen",
            screenshot: "Screenshot",
            record: "Record",
            stop: "Stop",
            copy: "Push Clipboard",
            waiting: "Viewer attached, waiting for frames...",
            fit: "Fit",
            fill: "Fill",
            actual: "1:1",
            custom: "Custom",
          }
        : {
            reconnect: "重连",
            disconnect: "断开",
            refresh: "刷新",
            fullRefresh: "全量刷新",
            pause: "暂停",
            resume: "恢复",
            fullscreen: "全屏",
            screenshot: "截图",
            record: "录制",
            stop: "停止",
            copy: "推送剪贴板",
            waiting: "查看器已附着，等待帧流...",
            fit: "适应",
            fill: "铺满",
            actual: "1:1",
            custom: "自定义",
          },
    [isEnglish],
  );

  const [snapshot, setSnapshot] = useState<DesktopSessionSnapshot | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [clipboardText, setClipboardText] = useState("");
  const [scaleMode, setScaleMode] = useState<ScaleMode>("fit");
  const [preserveAspectRatio, setPreserveAspectRatio] = useState(true);
  const [keyPassthrough, setKeyPassthrough] = useState(true);
  const [forceViewOnly, setForceViewOnly] = useState(false);
  const [zoomInput, setZoomInput] = useState("125");
  const [isRecording, setIsRecording] = useState(false);
  const [viewerStats, setViewerStats] = useState({
    droppedRecords: 0,
    queuedRecords: 0,
    surface: { width: 0, height: 0 },
  });

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorOverlayRef = useRef<HTMLDivElement | null>(null);
  const cursorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordinatorRef = useRef<VncStandaloneRenderCoordinator | null>(null);
  const cursorShapeRef = useRef<Uint8Array | null>(null);
  const cursorMetaRef = useRef<ViewerCursorState | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const pendingPointerRef = useRef<{ x: number; y: number; buttons: number } | null>(null);
  const pointerFrameRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const [displayPaused, setDisplayPaused] = useState(false);
  const snapshotPollIntervalMs = lowPerfMode ? 10000 : 4000;
  const reportActionError = (error: unknown) => {
    setStatusMessage(error instanceof Error ? error.message : String(error));
  };

  const syncCursorOverlay = useEffectEvent(() => {
    const surface = surfaceRef.current;
    const canvas = canvasRef.current;
    const overlay = cursorOverlayRef.current;
    const cursorCanvas = cursorCanvasRef.current;
    const cursor = cursorMetaRef.current;
    if (!surface || !canvas || !overlay || !cursorCanvas || !cursor || !cursor.visible) {
      if (overlay) overlay.style.display = "none";
      if (surface) surface.style.cursor = "";
      return;
    }
    const surfaceRect = surface.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) {
      overlay.style.display = "none";
      surface.style.cursor = "";
      return;
    }

    const scaleX = canvasRect.width / canvas.width;
    const scaleY = canvasRect.height / canvas.height;
    const left = canvasRect.left - surfaceRect.left + (cursor.x - cursor.hotspotX) * scaleX;
    const top = canvasRect.top - surfaceRect.top + (cursor.y - cursor.hotspotY) * scaleY;
    overlay.style.display = "block";
    overlay.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    overlay.style.width = `${Math.max(1, Math.round(cursor.width * scaleX))}px`;
    overlay.style.height = `${Math.max(1, Math.round(cursor.height * scaleY))}px`;
    surface.style.cursor = "none";
  });

  useEffect(() => {
    if (!connectionId) {
      return;
    }
    let cancelled = false;
    void getConnection(connectionId)
      .then(ensureApiValue)
      .then((node) => {
        if (cancelled || node.kind !== "config" || node.protocol !== "vnc") {
          return;
        }
        const advancedOptions =
          "vncAdvancedOptions" in node && node.vncAdvancedOptions && typeof node.vncAdvancedOptions === "object"
            ? node.vncAdvancedOptions
            : {};
        const nextScale = String(
          resolveVncOptionValue(
            "scalingMode",
            advancedOptions["scalingMode"],
            vncAppPreferences,
          ),
        );
        if (nextScale === "fill" || nextScale === "actual" || nextScale === "custom") {
          setScaleMode(nextScale);
        } else {
          setScaleMode("fit");
        }

        const nextPreserveAspect = resolveVncOptionValue(
          "preserveAspectRatio",
          advancedOptions["preserveAspectRatio"],
          vncAppPreferences,
        );
        setPreserveAspectRatio(Boolean(nextPreserveAspect));

        const nextKeyPassthrough = resolveVncOptionValue(
          "keyPassthrough",
          advancedOptions["keyPassthrough"],
          vncAppPreferences,
        );
        setKeyPassthrough(Boolean(nextKeyPassthrough));

        const nextViewOnly = resolveVncOptionValue(
          "viewOnly",
          advancedOptions["viewOnly"],
          vncAppPreferences,
        );
        setForceViewOnly(Boolean(nextViewOnly));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connectionId, vncAppPreferences]);

  useEffect(() => {
    void getDesktopSessionSnapshot(sessionId)
      .then(ensureApiValue)
      .then((next) => {
        setSnapshot(next);
        setClipboardText(next.clipboardText ?? "");
        setDisplayPaused(next.metadata.displayPaused);
      })
      .catch(() => undefined);
  }, [sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const renderer = new VncStandaloneRenderer(canvas);
    const coordinator = new VncStandaloneRenderCoordinator(renderer);
    coordinator.setCursorListener((cursor) => {
      const cursorCanvas = cursorCanvasRef.current;
      if (!cursorCanvas) {
        return;
      }
      cursorShapeRef.current = cursor.rgba;
      cursorMetaRef.current = {
        x: cursor.x,
        y: cursor.y,
        hotspotX: cursor.hotspotX,
        hotspotY: cursor.hotspotY,
        width: cursor.width,
        height: cursor.height,
        visible: cursor.visible,
      };
      const context = cursorCanvas.getContext("2d");
      if (!context) return;
      cursorCanvas.width = Math.max(1, cursor.width);
      cursorCanvas.height = Math.max(1, cursor.height);
      context.putImageData(
        new ImageData(new Uint8ClampedArray(cursor.rgba), cursor.width, cursor.height),
        0,
        0,
      );
      syncCursorOverlay();
    });
    coordinatorRef.current = coordinator;

    const controlChannel = new Channel<DesktopViewerControlEventV2>();
    controlChannel.onmessage = (event) => {
      if (event.snapshot) {
        setSnapshot(event.snapshot);
        setClipboardText(event.snapshot.clipboardText ?? "");
        setDisplayPaused(event.snapshot.metadata.displayPaused);
      } else if (event.cursor) {
        cursorMetaRef.current = event.cursor;
        syncCursorOverlay();
      }
      if (event.message) {
        setStatusMessage(event.message);
      }
      if (event.clipboard !== undefined) {
        setClipboardText(event.clipboard ?? "");
      }
    };

    const frameChannel = new Channel<ArrayBuffer>();
    frameChannel.onmessage = (buffer) => {
      coordinator.enqueueBytes(buffer);
      setViewerStats(coordinator.getStats());
    };

    void attachDesktopViewer({ sessionId, controlChannel, frameChannel })
      .then(ensureApiSuccess)
      .catch(reportActionError);

    return () => {
      void detachDesktopViewer(sessionId).then(ensureApiSuccess).catch(() => undefined);
      if (pointerFrameRef.current !== null) {
        window.cancelAnimationFrame(pointerFrameRef.current);
        pointerFrameRef.current = null;
      }
      pendingPointerRef.current = null;
      coordinator.destroy();
      coordinatorRef.current = null;
    };
  }, [sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    const onBlur = () => {
      const keys = Array.from(pressedKeysRef.current);
      pressedKeysRef.current.clear();
      for (const key of keys) {
        void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
      }
    };
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      onBlur();
    };
  }, [sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    const poll = window.setInterval(() => {
      void getDesktopSessionSnapshot(sessionId)
        .then(ensureApiValue)
        .then((next) => {
          setSnapshot(next);
          setDisplayPaused(next.metadata.displayPaused);
          setClipboardText((current) => (current === "" ? (next.clipboardText ?? "") : current));
        })
        .catch(() => undefined);
    }, snapshotPollIntervalMs);
    return () => window.clearInterval(poll);
  }, [sessionId, snapshotPollIntervalMs]);

  useEffect(() => {
    syncCursorOverlay();
  });

  const remoteWidth = snapshot?.metadata.width ?? viewerStats.surface.width;
  const remoteHeight = snapshot?.metadata.height ?? viewerStats.surface.height;
  const zoom = Math.min(300, Math.max(25, Number.parseInt(zoomInput, 10) || 125));
  const canvasStyle: CSSProperties =
    scaleMode === "actual"
      ? { width: `${remoteWidth}px`, height: `${remoteHeight}px` }
      : scaleMode === "custom"
        ? {
            width: `${Math.round((remoteWidth * zoom) / 100)}px`,
            height: `${Math.round((remoteHeight * zoom) / 100)}px`,
          }
        : scaleMode === "fill"
          ? {
              width: "100%",
              height: "100%",
              objectFit: preserveAspectRatio ? "contain" : "fill",
            }
          : preserveAspectRatio
            ? { width: "100%", height: "auto", objectFit: "contain" }
            : { width: "100%", height: "100%", objectFit: "fill" };

  const sessionInteractive =
    snapshot?.state === "connected" || snapshot?.state === "ready" || snapshot?.state === "degraded";
  const pointerInteractive = sessionInteractive && !forceViewOnly;

  const resolveRemotePoint = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || remoteWidth <= 0 || remoteHeight <= 0 || rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return {
      x: Math.min(remoteWidth - 1, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * remoteWidth))),
      y: Math.min(remoteHeight - 1, Math.max(0, Math.round(((clientY - rect.top) / rect.height) * remoteHeight))),
    };
  };

  const queuePointerSend = (clientX: number, clientY: number, buttons: number) => {
    if (!pointerInteractive || !snapshot?.capabilities.pointerInput) return;
    const point = resolveRemotePoint(clientX, clientY);
    if (!point) return;
    pendingPointerRef.current = { ...point, buttons };
    if (pointerFrameRef.current !== null) return;
    pointerFrameRef.current = window.requestAnimationFrame(() => {
      pointerFrameRef.current = null;
      const pending = pendingPointerRef.current;
      pendingPointerRef.current = null;
      if (!pending) return;
      void sendDesktopPointer({ sessionId, ...pending }).then(ensureApiSuccess);
    });
  };

  const shouldPassKeyToRemote = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!keyPassthrough) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return false;
      }
      const key = event.key.toLowerCase();
      if (key === "tab" || key.startsWith("f")) {
        return false;
      }
    }
    return true;
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--app-page-bg)] text-[color:var(--theme-text-primary)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[color:var(--theme-border-primary)] px-3 py-2">
        <Button size="sm" variant="secondary" className="rounded-full" onClick={() => void reconnectDesktopSession(sessionId).then(ensureApiSuccess).catch(reportActionError)}>
          {text.reconnect}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-full"
          onClick={() =>
            void closeRuntimeSession(sessionId).then(ensureApiSuccess)
              .then(() => onSessionClosed?.())
              .catch(reportActionError)
          }
        >
          {text.disconnect}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={() => void refreshDesktopSession({ sessionId, full: false }).then(ensureApiSuccess).catch(reportActionError)}>
          <RefreshCcw className="mr-1 h-4 w-4" />
          {text.refresh}
        </Button>
        <Button size="sm" variant="secondary" className="rounded-full" onClick={() => void refreshDesktopSession({ sessionId, full: true }).then(ensureApiSuccess).catch(reportActionError)}>
          <RotateCcw className="mr-1 h-4 w-4" />
          {text.fullRefresh}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          onClick={() =>
            void setDesktopDisplayPaused({ sessionId, paused: !displayPaused }).then(ensureApiSuccess).then(() => setDisplayPaused((prev) => !prev))
              .catch(reportActionError)
          }
        >
          {displayPaused ? <Play className="mr-1 h-4 w-4" /> : <Pause className="mr-1 h-4 w-4" />}
          {displayPaused ? text.resume : text.pause}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          onClick={() => {
            if (document.fullscreenElement === surfaceRef.current) {
              void document.exitFullscreen().catch(() => undefined);
              void setDesktopFullscreen({ sessionId, fullscreen: false }).then(ensureApiSuccess).catch(() => undefined);
            } else {
              void surfaceRef.current?.requestFullscreen().then(() => {
                void setDesktopFullscreen({ sessionId, fullscreen: true }).then(ensureApiSuccess).catch(() => undefined);
              }).catch(() => undefined);
            }
          }}
        >
          <Expand className="mr-1 h-4 w-4" />
          {text.fullscreen}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          onClick={() => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            canvas.toBlob((blob) => {
              if (!blob) return;
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `vnc-${sessionId}-${Date.now()}.png`;
              a.click();
              URL.revokeObjectURL(url);
            }, "image/png");
          }}
        >
          <Camera className="mr-1 h-4 w-4" />
          {text.screenshot}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="rounded-full"
          onClick={() => {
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
              a.download = `vnc-${sessionId}-${Date.now()}.webm`;
              a.click();
              URL.revokeObjectURL(url);
              mediaRecorderRef.current = null;
              recordingChunksRef.current = [];
            };
            mediaRecorderRef.current = recorder;
            recorder.start();
            setIsRecording(true);
          }}
        >
          <Video className="mr-1 h-4 w-4" />
          {isRecording ? text.stop : text.record}
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <select
            className="h-8 rounded-full border border-[color:var(--theme-border-primary)] bg-[color:var(--theme-bg-secondary)] px-3 text-xs"
            value={scaleMode}
            onChange={(event) => setScaleMode(event.target.value as ScaleMode)}
          >
            <option value="fit">{text.fit}</option>
            <option value="fill">{text.fill}</option>
            <option value="actual">{text.actual}</option>
            <option value="custom">{text.custom}</option>
          </select>
          {scaleMode === "custom" ? (
            <Input
              className="h-8 w-20 rounded-full"
              value={zoomInput}
              onChange={(event) => setZoomInput(event.target.value.replace(/[^\d]/g, ""))}
            />
          ) : null}
          <Input
            className="h-8 w-56 rounded-full"
            value={clipboardText}
            onChange={(event) => setClipboardText(event.target.value)}
            placeholder={isEnglish ? "Clipboard text" : "剪贴板文本"}
          />
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={() => void setDesktopClipboard({ sessionId, text: clipboardText }).then(ensureApiSuccess).catch(reportActionError)}
          >
            {text.copy}
          </Button>
        </div>
      </div>

      <div
        ref={surfaceRef}
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-hidden outline-none"
        onMouseDown={(event) => {
          surfaceRef.current?.focus();
          queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons("vnc", event.buttons));
        }}
        onMouseMove={(event) => queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons("vnc", event.buttons))}
        onMouseUp={(event) => {
          queuePointerSend(event.clientX, event.clientY, mapDesktopPointerButtons("vnc", event.buttons));
        }}
        onWheel={(event) => {
          if (!pointerInteractive || !snapshot?.capabilities.pointerInput) return;
          event.preventDefault();
          const point = resolveRemotePoint(event.clientX, event.clientY);
          if (!point) return;
          for (const buttons of createVncWheelButtonPulses(event.deltaY)) {
            void sendDesktopPointer({ sessionId, x: point.x, y: point.y, buttons }).then(ensureApiSuccess);
          }
        }}
        onKeyDown={(event) => {
          if (!pointerInteractive || !snapshot?.capabilities.keyboardInput) return;
          if (!shouldPassKeyToRemote(event)) {
            return;
          }
          event.preventDefault();
          const key = event.code.startsWith("Key") || event.code.startsWith("Digit") ? event.key : event.code || event.key;
          if (pressedKeysRef.current.has(key)) return;
          pressedKeysRef.current.add(key);
          void sendDesktopKey({ sessionId, key, down: true }).then(ensureApiSuccess);
        }}
        onKeyUp={(event) => {
          if (!pointerInteractive || !snapshot?.capabilities.keyboardInput) return;
          if (!shouldPassKeyToRemote(event)) {
            return;
          }
          event.preventDefault();
          const key = event.code.startsWith("Key") || event.code.startsWith("Digit") ? event.key : event.code || event.key;
          pressedKeysRef.current.delete(key);
          void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
        }}
      >
        <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
          <canvas
            ref={canvasRef}
            className="rounded-2xl shadow-[0_24px_70px_rgba(0,0,0,0.3)]"
            style={canvasStyle}
          />
        </div>
        <div
          ref={cursorOverlayRef}
          className="pointer-events-none absolute left-0 top-0 hidden overflow-hidden"
          style={{ willChange: "transform" }}
        >
          <canvas ref={cursorCanvasRef} className="h-full w-full" />
        </div>
        <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_80%,black)] px-3 py-1 text-xs text-[color:var(--theme-text-primary)]">
          {statusMessage || (!sessionInteractive ? text.waiting : `${(snapshot?.transport.effectiveFps ?? 0).toFixed(1)} FPS`)}
        </div>
      </div>
    </div>
  );
}
