import { ensureApiSuccess } from "@services/client/tauri-client";
import { sendDesktopKey, sendDesktopPointer } from "@services/api/desktop-sessions";
import { resolveRemoteDesktopPoint } from "./workspace-desktop-view-helpers";

export function queueDesktopPointerSend(params: {
  sessionInteractive: boolean;
  pointerInput: boolean;
  canvas: HTMLCanvasElement | null;
  remoteWidth: number;
  remoteHeight: number;
  clientX: number;
  clientY: number;
  buttons: number;
  sessionId: string;
  pendingPointerRef: React.MutableRefObject<{ x: number; y: number; buttons: number } | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
}) {
  const {
    sessionInteractive,
    pointerInput,
    canvas,
    remoteWidth,
    remoteHeight,
    clientX,
    clientY,
    buttons,
    sessionId,
    pendingPointerRef,
    pointerFlushFrameRef,
  } = params;

  if (!sessionInteractive || !pointerInput) return;
  const point = resolveRemoteDesktopPoint({
    canvas,
    remoteWidth,
    remoteHeight,
    clientX,
    clientY,
  });
  if (!point) return;

  pendingPointerRef.current = { ...point, buttons };
  if (pointerFlushFrameRef.current !== null) return;
  pointerFlushFrameRef.current = window.requestAnimationFrame(() => {
    pointerFlushFrameRef.current = null;
    const pending = pendingPointerRef.current;
    pendingPointerRef.current = null;
    if (!pending) return;
    void sendDesktopPointer({ sessionId, ...pending }).then(ensureApiSuccess);
  });
}

export function sendDesktopKeyCombo(sessionId: string, keys: string[]) {
  for (const key of keys) {
    void sendDesktopKey({ sessionId, key, down: true }).then(ensureApiSuccess);
  }
  for (const key of [...keys].reverse()) {
    void sendDesktopKey({ sessionId, key, down: false }).then(ensureApiSuccess);
  }
}
