import type {
  DesktopPerformanceProfile,
  DesktopSessionMetadataDelta,
  DesktopSessionSnapshot,
  DesktopViewerControlEventV2,
  RuntimeErrorV3,
} from "@services/api/desktop-sessions";
import type { DesktopCursorShapeRecordV2 } from "@services/desktop/desktop-gl-renderer";
import type { CSSProperties } from "react";

export type ScaleMode = "fit" | "fill" | "actual" | "custom";
export type BandwidthMode = "auto" | "manual" | "unlimited";
export type ViewerCursorState = NonNullable<DesktopViewerControlEventV2["cursor"]>;
export type ViewerStats = {
  droppedRecords: number;
  queuedRecords: number;
  surface: { width: number; height: number };
};

export const PROFILE_OPTIONS: Array<[DesktopPerformanceProfile, string]> = [
  ["lan1080p60", "desktopSessionView.profileLan1080p60"],
  ["qhd60", "desktopSessionView.profileQhd60"],
  ["wanBalanced", "desktopSessionView.profileWanBalanced"],
];

export const SPECIAL_KEYS: Array<[string, string[]]> = [
  ["Ctrl+Alt+Del", ["ControlLeft", "AltLeft", "Delete"]],
  ["Alt+Tab", ["AltLeft", "Tab"]],
  ["Alt+F4", ["AltLeft", "F4"]],
  ["Ctrl+Shift+Esc", ["ControlLeft", "ShiftLeft", "Escape"]],
];

const MESSAGE_KEY_PATTERN = /^[a-z]+(?:\.[A-Za-z0-9_-]+)+$/;

export function getDesktopSessionText(
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  return {
    refresh: t("desktopSessionView.refresh"),
    full: t("desktopSessionView.full"),
    reconnect: t("desktopSessionView.reconnect"),
    disconnect: t("desktopSessionView.disconnect"),
    pause: t("desktopSessionView.pause"),
    resume: t("desktopSessionView.resume"),
    fullscreen: t("desktopSessionView.fullscreen"),
    screenshot: t("desktopSessionView.screenshot"),
    record: t("desktopSessionView.record"),
    stop: t("desktopSessionView.stop"),
    log: t("desktopSessionView.log"),
    logTitle: t("desktopSessionView.logTitle"),
    logDescription: t("desktopSessionView.logDescription"),
    logSearchPlaceholder: t("desktopSessionView.logSearchPlaceholder"),
    copyLog: t("desktopSessionView.copyLog"),
    clearLog: t("desktopSessionView.clearLog"),
    logCopied: t("desktopSessionView.logCopied"),
    logCopyFailed: t("desktopSessionView.logCopyFailed"),
    noLogMatches: t("desktopSessionView.noLogMatches"),
    noViewerEvents: t("desktopSessionSidebar.noViewerEvents"),
    waiting: t("desktopSessionView.waiting"),
    print: t("desktopSessionView.print"),
    securityAlertUnencrypted: t("desktopSessionView.securityAlertUnencrypted"),
    securityAlertIdentityStrict: t("desktopSessionView.securityAlertIdentityStrict"),
    securityAlertIdentityWarn: t("desktopSessionView.securityAlertIdentityWarn"),
  };
}

export function syncDesktopSnapshot(
  next: DesktopSessionSnapshot,
  setSnapshot: (value: DesktopSessionSnapshot) => void,
  setClipboardText: (value: string) => void,
  setStatusMessage: (value: string) => void,
  t: (key: string, params?: Record<string, string | number>) => string,
  setProfileState: (value: DesktopPerformanceProfile) => void,
  setTargetFpsInput: (value: string) => void,
  setBandwidthMode: (value: BandwidthMode) => void,
  setBandwidthLimitInput: (value: string) => void,
) {
  setSnapshot(next);
  setClipboardText(next.clipboardText ?? "");
  const nextMessage = resolveDesktopRuntimeErrorMessage(t, next.lastRuntimeError, next.lastError);
  if (nextMessage) {
    setStatusMessage(nextMessage);
  }
  setProfileState(next.profile);
  setTargetFpsInput(String(next.metadata.targetFps));
  setBandwidthMode(next.metadata.bandwidthMode as BandwidthMode);
  setBandwidthLimitInput(String(next.metadata.bandwidthLimitKib));
}

function toI18nArgs(
  args?: Record<string, string> | null,
): Record<string, string | number> | undefined {
  if (!args) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(args).map(([key, value]) => [key, String(value)]),
  );
}

export function isDesktopMessageKey(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  return MESSAGE_KEY_PATTERN.test(trimmed) && trimmed.includes(".");
}

export function resolveDesktopMessage(
  t: (key: string, params?: Record<string, string | number>) => string,
  message: string | null | undefined,
  args?: Record<string, string> | null,
): string {
  if (!message) {
    return "";
  }
  const trimmed = message.trim();
  if (!trimmed) {
    return "";
  }
  return isDesktopMessageKey(trimmed) ? t(trimmed, toI18nArgs(args)) : trimmed;
}

export function resolveDesktopRuntimeErrorMessage(
  t: (key: string, params?: Record<string, string | number>) => string,
  runtimeError?: RuntimeErrorV3 | null,
  fallbackMessage?: string | null,
  fallbackArgs?: Record<string, string> | null,
): string {
  if (runtimeError?.messageKey) {
    return resolveDesktopMessage(t, runtimeError.messageKey, runtimeError.args);
  }
  return resolveDesktopMessage(t, fallbackMessage ?? "", fallbackArgs);
}

export function mergeDesktopSnapshotFields(
  current: DesktopSessionSnapshot | null,
  event: DesktopViewerControlEventV2,
) {
  if (!current) return current;
  const metadataDelta = event.metadata ?? null;
  return {
    ...current,
    state: event.state ?? current.state,
    capabilities: event.capabilities ?? current.capabilities,
    metadata: mergeDesktopMetadataDelta(current.metadata, metadataDelta, event.trust),
    workerState: event.workerState ?? current.workerState,
    renderer: event.renderer ?? current.renderer,
    transport: event.transport ?? current.transport,
    clipboardText:
      event.clipboard === undefined ? current.clipboardText : event.clipboard,
    companion: event.companion ?? current.companion,
    lastError:
      event.message === undefined
        ? current.lastError
        : event.state === "error"
          ? event.message
          : current.lastError,
    lastRuntimeError:
      event.runtimeError === undefined
        ? current.lastRuntimeError
        : event.runtimeError,
    lastFailureKind:
      event.lastFailureKind === undefined ? current.lastFailureKind : event.lastFailureKind,
    actionRequired:
      event.actionRequired === undefined ? current.actionRequired : event.actionRequired,
  };
}

function mergeDesktopMetadataDelta(
  current: DesktopSessionSnapshot["metadata"],
  delta: DesktopSessionMetadataDelta | null,
  trust: DesktopSessionSnapshot["metadata"]["security"] | null | undefined,
): DesktopSessionSnapshot["metadata"] {
  if (!delta && trust === undefined) {
    return current;
  }
  return {
    ...current,
    ...(delta ?? {}),
    security: trust === undefined ? (delta?.security ?? current.security) : trust,
  };
}

export function syncDesktopViewerStats(
  current: ViewerStats,
  next: ViewerStats,
) {
  return current.droppedRecords === next.droppedRecords &&
    current.queuedRecords === next.queuedRecords &&
    current.surface.width === next.surface.width &&
    current.surface.height === next.surface.height
    ? current
    : next;
}

function resolveRenderedCanvasRect(canvas: HTMLCanvasElement) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || canvas.width <= 0 || canvas.height <= 0) {
    return null;
  }

  const objectFit = window.getComputedStyle(canvas).objectFit || "fill";
  if (objectFit === "fill") {
    return rect;
  }

  const intrinsicWidth = canvas.width;
  const intrinsicHeight = canvas.height;
  let scaleX = rect.width / intrinsicWidth;
  let scaleY = rect.height / intrinsicHeight;

  if (objectFit === "contain") {
    const scale = Math.min(scaleX, scaleY);
    scaleX = scale;
    scaleY = scale;
  } else if (objectFit === "cover") {
    const scale = Math.max(scaleX, scaleY);
    scaleX = scale;
    scaleY = scale;
  }

  const renderedWidth = intrinsicWidth * scaleX;
  const renderedHeight = intrinsicHeight * scaleY;
  const left = rect.left + (rect.width - renderedWidth) / 2;
  const top = rect.top + (rect.height - renderedHeight) / 2;

  return {
    left,
    top,
    width: renderedWidth,
    height: renderedHeight,
  };
}

export function syncDesktopCursorOverlay(params: {
  surface: HTMLDivElement | null;
  canvas: HTMLCanvasElement | null;
  overlay: HTMLDivElement | null;
  cursorCanvas: HTMLCanvasElement | null;
  cursor: ViewerCursorState | null;
  cursorShape: DesktopCursorShapeRecordV2 | null;
}) {
  const { surface, canvas, overlay, cursorCanvas, cursor, cursorShape } = params;
  if (!surface || !canvas || !overlay || !cursorCanvas || !cursor || !cursorShape || !cursor.visible) {
    if (overlay) overlay.style.display = "none";
    if (surface) surface.style.cursor = "";
    return;
  }

  const surfaceRect = surface.getBoundingClientRect();
  const canvasRect = resolveRenderedCanvasRect(canvas);
  if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) {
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
}

export function drawDesktopCursorShape(
  canvas: HTMLCanvasElement | null,
  cursor: DesktopCursorShapeRecordV2 | null,
) {
  if (!canvas) return;
  const context = canvas.getContext("2d");
  if (!context) return;

  if (!cursor || cursor.rgba.byteLength === 0) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  canvas.width = Math.max(1, cursor.width);
  canvas.height = Math.max(1, cursor.height);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.putImageData(
    new ImageData(new Uint8ClampedArray(cursor.rgba), cursor.width, cursor.height),
    0,
    0,
  );
}

export function resolveDesktopCanvasStyle(
  scaleMode: ScaleMode,
  remoteWidth: number,
  remoteHeight: number,
  zoomInput: string,
  preserveAspectRatio = true,
): CSSProperties {
  const zoom = Math.min(300, Math.max(25, Number.parseInt(zoomInput, 10) || 125));
  return scaleMode === "actual"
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
          ? { width: "100%", height: "100%", objectFit: "contain" }
          : { width: "100%", height: "100%", objectFit: "fill" };
}

export function resolveRemoteDesktopPoint(params: {
  canvas: HTMLCanvasElement | null;
  remoteWidth: number;
  remoteHeight: number;
  clientX: number;
  clientY: number;
}) {
  const { canvas, remoteWidth, remoteHeight, clientX, clientY } = params;
  if (!canvas || remoteWidth <= 0 || remoteHeight <= 0) {
    return null;
  }
  const rect = resolveRenderedCanvasRect(canvas);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  return {
    x: Math.min(remoteWidth - 1, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * remoteWidth))),
    y: Math.min(remoteHeight - 1, Math.max(0, Math.round(((clientY - rect.top) / rect.height) * remoteHeight))),
  };
}
