import type { DesktopPerformanceProfile, DesktopViewerControlEventV2 } from "@services/api/desktop-sessions";
import type {
  DesktopCursorShapeRecordV2,
  DesktopRenderCoordinator,
} from "@services/runtime/desktop-viewer";
import type { VncStandaloneRenderCoordinator } from "@services/runtime/vnc-standalone-renderer";
import type { TranslateFn } from "@i18n/messages";

export type ScaleMode = "fit" | "fill" | "actual" | "custom";
export type BandwidthMode = "auto" | "manual" | "unlimited";
export type ViewerCursorState = NonNullable<DesktopViewerControlEventV2["cursor"]>;
export type DesktopCoordinatorLike =
  | DesktopRenderCoordinator
  | VncStandaloneRenderCoordinator;

export const PROFILE_OPTIONS: Array<[DesktopPerformanceProfile, string]> = [
  ["lan1080p60", "workspaceDesktopView.profileLan1080p60"],
  ["qhd60", "workspaceDesktopView.profileQhd60"],
  ["wanBalanced", "workspaceDesktopView.profileWanBalanced"],
];

export const SPECIAL_KEYS: Array<[string, string[]]> = [
  ["Ctrl+Alt+Del", ["ControlLeft", "AltLeft", "Delete"]],
  ["Alt+Tab", ["AltLeft", "Tab"]],
  ["Alt+F4", ["AltLeft", "F4"]],
  ["Ctrl+Shift+Esc", ["ControlLeft", "ShiftLeft", "Escape"]],
];

export function getWorkspaceDesktopViewText(t: TranslateFn) {
  return {
    refresh: t("workspaceDesktopView.refresh"),
    full: t("workspaceDesktopView.full"),
    reconnect: t("workspaceDesktopView.reconnect"),
    disconnect: t("workspaceDesktopView.disconnect"),
    pause: t("workspaceDesktopView.pause"),
    resume: t("workspaceDesktopView.resume"),
    fullscreen: t("workspaceDesktopView.fullscreen"),
    screenshot: t("workspaceDesktopView.screenshot"),
    record: t("workspaceDesktopView.record"),
    stop: t("workspaceDesktopView.stop"),
    waiting: t("workspaceDesktopView.waiting"),
  };
}

export function syncDesktopCursorOverlay(args: {
  surface: HTMLDivElement | null;
  canvas: HTMLCanvasElement | null;
  overlay: HTMLDivElement | null;
  cursorCanvas: HTMLCanvasElement | null;
  cursor: ViewerCursorState | null;
  cursorShape: DesktopCursorShapeRecordV2 | null;
}) {
  const { surface, canvas, overlay, cursorCanvas, cursor, cursorShape } = args;
  if (!surface || !canvas || !overlay || !cursorCanvas || !cursor || !cursorShape || !cursor.visible) {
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
  const left =
    canvasRect.left -
    surfaceRect.left +
    (cursor.x - cursor.hotspotX) * scaleX;
  const top =
    canvasRect.top -
    surfaceRect.top +
    (cursor.y - cursor.hotspotY) * scaleY;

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
