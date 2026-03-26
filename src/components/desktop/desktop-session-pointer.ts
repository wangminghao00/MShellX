import { resolveRemoteDesktopPoint } from "./desktop-session-helpers";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";

const DRAG_POINTER_FLUSH_MS = 8;

export type DesktopPointerPayload = {
  x: number;
  y: number;
  buttons: number;
};

export type DesktopPointerSendMode = "immediate" | "move";

function isSamePointerPayload(
  current: DesktopPointerPayload | null,
  next: DesktopPointerPayload | null,
) {
  return current?.x === next?.x &&
    current?.y === next?.y &&
    current?.buttons === next?.buttons;
}

function cancelQueuedPointerFlush(params: {
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  pointerFlushTimeoutRef: React.MutableRefObject<number | null>;
}) {
  const { pointerFlushFrameRef, pointerFlushTimeoutRef } = params;
  if (pointerFlushFrameRef.current !== null) {
    window.cancelAnimationFrame(pointerFlushFrameRef.current);
    pointerFlushFrameRef.current = null;
  }
  if (pointerFlushTimeoutRef.current !== null) {
    window.clearTimeout(pointerFlushTimeoutRef.current);
    pointerFlushTimeoutRef.current = null;
  }
}

function flushPendingPointer(params: {
  pendingPointerRef: React.MutableRefObject<DesktopPointerPayload | null>;
  lastPointerSentRef: React.MutableRefObject<DesktopPointerPayload | null>;
  sendPointer: (payload: DesktopPointerPayload) => Promise<void>;
}) {
  const { pendingPointerRef, lastPointerSentRef, sendPointer } = params;
  const pending = pendingPointerRef.current;
  pendingPointerRef.current = null;
  if (!pending || isSamePointerPayload(lastPointerSentRef.current, pending)) {
    return;
  }
  lastPointerSentRef.current = pending;
  void sendPointer(pending).catch(ignoreDesktopSessionGone);
}

function snapPointerToCorner(
  payload: DesktopPointerPayload,
  remoteWidth: number,
  remoteHeight: number,
  cornerSnapThreshold: number,
) {
  if (cornerSnapThreshold <= 0) {
    return payload;
  }

  const maxX = Math.max(0, remoteWidth - 1);
  const maxY = Math.max(0, remoteHeight - 1);
  const threshold = Math.max(0, cornerSnapThreshold);
  return {
    x: payload.x <= threshold ? 0 : payload.x >= maxX - threshold ? maxX : payload.x,
    y: payload.y <= threshold ? 0 : payload.y >= maxY - threshold ? maxY : payload.y,
    buttons: payload.buttons,
  };
}

export function clearQueuedDesktopPointerSend(params: {
  pendingPointerRef: React.MutableRefObject<DesktopPointerPayload | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  pointerFlushTimeoutRef: React.MutableRefObject<number | null>;
  lastPointerSentRef: React.MutableRefObject<DesktopPointerPayload | null>;
}) {
  const {
    pendingPointerRef,
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
    lastPointerSentRef,
  } = params;

  cancelQueuedPointerFlush({
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
  });
  pendingPointerRef.current = null;
  lastPointerSentRef.current = null;
}

export function queueDesktopPointerSend(params: {
  sessionInteractive: boolean;
  pointerInput: boolean;
  canvas: HTMLCanvasElement | null;
  remoteWidth: number;
  remoteHeight: number;
  pointerEventIntervalMs: number;
  cornerSnapThreshold: number;
  clientX: number;
  clientY: number;
  buttons: number;
  mode: DesktopPointerSendMode;
  pendingPointerRef: React.MutableRefObject<DesktopPointerPayload | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  pointerFlushTimeoutRef: React.MutableRefObject<number | null>;
  lastPointerSentRef: React.MutableRefObject<DesktopPointerPayload | null>;
  sendPointer: (payload: DesktopPointerPayload) => Promise<void>;
}) {
  const {
    sessionInteractive,
    pointerInput,
    canvas,
    remoteWidth,
    remoteHeight,
    pointerEventIntervalMs,
    cornerSnapThreshold,
    clientX,
    clientY,
    buttons,
    mode,
    pendingPointerRef,
    pointerFlushFrameRef,
    pointerFlushTimeoutRef,
    lastPointerSentRef,
    sendPointer,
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

  const payload = snapPointerToCorner(
    { ...point, buttons },
    remoteWidth,
    remoteHeight,
    cornerSnapThreshold,
  );
  if (mode === "immediate") {
    cancelQueuedPointerFlush({
      pointerFlushFrameRef,
      pointerFlushTimeoutRef,
    });
    pendingPointerRef.current = null;
    if (isSamePointerPayload(lastPointerSentRef.current, payload)) {
      return;
    }
    lastPointerSentRef.current = payload;
    void sendPointer(payload).catch(ignoreDesktopSessionGone);
    return;
  }

  if (
    isSamePointerPayload(lastPointerSentRef.current, payload) ||
    isSamePointerPayload(pendingPointerRef.current, payload)
  ) {
    return;
  }

  pendingPointerRef.current = payload;
  const throttledIntervalMs =
    pointerEventIntervalMs > 0
      ? pointerEventIntervalMs
      : buttons !== 0
        ? DRAG_POINTER_FLUSH_MS
        : 0;
  if (throttledIntervalMs > 0) {
    if (pointerFlushTimeoutRef.current !== null) {
      return;
    }
    pointerFlushTimeoutRef.current = window.setTimeout(() => {
      pointerFlushTimeoutRef.current = null;
      flushPendingPointer({
        pendingPointerRef,
        lastPointerSentRef,
        sendPointer,
      });
    }, throttledIntervalMs);
    return;
  }

  if (pointerFlushFrameRef.current !== null) {
    return;
  }
  pointerFlushFrameRef.current = window.requestAnimationFrame(() => {
    pointerFlushFrameRef.current = null;
    flushPendingPointer({
      pendingPointerRef,
      lastPointerSentRef,
      sendPointer,
    });
  });
}

export function sendDesktopKeyCombo(
  keys: string[],
  sendKey: (payload: { key: string; down: boolean }) => Promise<void>,
) {
  for (const key of keys) {
    void sendKey({ key, down: true }).catch(ignoreDesktopSessionGone);
  }
  for (const key of [...keys].reverse()) {
    void sendKey({ key, down: false }).catch(ignoreDesktopSessionGone);
  }
}
