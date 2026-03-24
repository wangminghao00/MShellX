"use client";

import { cn } from "@utils/cn";
import { mapDesktopPointerButtons } from "@models/runtime/vnc-pointer";
import type { DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import type { CSSProperties, KeyboardEvent, MutableRefObject } from "react";

type WorkspaceDesktopViewSurfaceProps = {
  protocol: "vnc" | "rdp";
  sessionInteractive: boolean;
  lowPerfMode: boolean;
  sessionId: string;
  snapshot: DesktopSessionSnapshot | null;
  remoteWidth: number;
  remoteHeight: number;
  canvasStyle: CSSProperties;
  statusText: string;
  surfaceRef: MutableRefObject<HTMLDivElement | null>;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  cursorOverlayRef: MutableRefObject<HTMLDivElement | null>;
  cursorCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  pressedKeysRef: MutableRefObject<Set<string>>;
  onPointerSend: (clientX: number, clientY: number, buttons: number) => void;
  onWheelSend: (clientX: number, clientY: number, deltaY: number) => void;
  onKeyDownSend: (key: string) => void;
  onKeyUpSend: (key: string) => void;
};

function normalizeDesktopKey(event: KeyboardEvent<HTMLDivElement>) {
  return event.code.startsWith("Key") || event.code.startsWith("Digit")
    ? event.key
    : event.code || event.key;
}

export function WorkspaceDesktopViewSurface({
  protocol,
  sessionInteractive,
  lowPerfMode,
  snapshot,
  canvasStyle,
  statusText,
  surfaceRef,
  canvasRef,
  cursorOverlayRef,
  cursorCanvasRef,
  pressedKeysRef,
  onPointerSend,
  onWheelSend,
  onKeyDownSend,
  onKeyUpSend,
}: WorkspaceDesktopViewSurfaceProps) {
  return (
    <div
      ref={surfaceRef}
      tabIndex={0}
      className="relative min-h-[420px] overflow-hidden rounded-[32px] border border-[color:var(--theme-border-primary)] bg-[radial-gradient(circle_at_top_left,color-mix(in_srgb,var(--theme-accent)_16%,transparent),transparent_40%),color-mix(in_srgb,var(--theme-bg-secondary)_92%,transparent)] outline-none"
      onMouseDown={(event) => {
        surfaceRef.current?.focus();
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons),
        );
      }}
      onMouseMove={(event) =>
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons),
        )
      }
      onMouseUp={(event) => {
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons),
        );
      }}
      onWheel={(event) => {
        if (!sessionInteractive || !snapshot?.capabilities.pointerInput) return;
        event.preventDefault();
        onWheelSend(event.clientX, event.clientY, event.deltaY);
      }}
      onKeyDown={(event) => {
        if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
        event.preventDefault();
        const key = normalizeDesktopKey(event);
        if (pressedKeysRef.current.has(key)) return;
        pressedKeysRef.current.add(key);
        onKeyDownSend(key);
      }}
      onKeyUp={(event) => {
        if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
        event.preventDefault();
        const key = normalizeDesktopKey(event);
        pressedKeysRef.current.delete(key);
        onKeyUpSend(key);
      }}
    >
      <div className="flex h-full w-full items-center justify-center overflow-auto p-4">
        <canvas
          ref={canvasRef}
          className="rounded-2xl shadow-[0_24px_90px_rgba(0,0,0,0.34)]"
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
      <div
        className={cn(
          "pointer-events-none absolute left-4 top-4 rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,black)] px-3 py-2 text-xs text-[color:var(--theme-text-primary)]",
          lowPerfMode ? "" : "backdrop-blur",
        )}
      >
        {statusText}
      </div>
    </div>
  );
}
