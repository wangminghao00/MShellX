import { resolveRemoteDesktopPoint } from "./desktop-session-helpers";
import { ignoreDesktopSessionGone } from "./desktop-session-errors";

type PointerPayload = {
  x: number;
  y: number;
  buttons: number;
};

export function queueDesktopPointerSend(params: {
  sessionInteractive: boolean;
  pointerInput: boolean;
  canvas: HTMLCanvasElement | null;
  remoteWidth: number;
  remoteHeight: number;
  clientX: number;
  clientY: number;
  buttons: number;
  pendingPointerRef: React.MutableRefObject<{ x: number; y: number; buttons: number } | null>;
  pointerFlushFrameRef: React.MutableRefObject<number | null>;
  sendPointer: (payload: PointerPayload) => Promise<void>;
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
    pendingPointerRef,
    pointerFlushFrameRef,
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

  pendingPointerRef.current = { ...point, buttons };
  if (pointerFlushFrameRef.current !== null) return;
  pointerFlushFrameRef.current = window.requestAnimationFrame(() => {
    pointerFlushFrameRef.current = null;
    const pending = pendingPointerRef.current;
    pendingPointerRef.current = null;
    if (!pending) return;
    void sendPointer(pending).catch(ignoreDesktopSessionGone);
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
