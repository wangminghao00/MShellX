"use client";

import { useEffect, useRef } from "react";
import { cn } from "@utils/cn";
import { mapDesktopPointerButtons } from "@models/runtime/vnc-pointer";
import type { DesktopSessionSnapshot } from "@services/api/desktop-sessions";
import type { CSSProperties, KeyboardEvent, MutableRefObject, PointerEvent as ReactPointerEvent } from "react";
import type { DesktopPointerSendMode } from "./desktop-session-pointer";

type DesktopSessionSurfaceProps = {
  protocol: "vnc" | "rdp";
  sessionInteractive: boolean;
  lowPerfMode: boolean;
  sessionId: string;
  snapshot: DesktopSessionSnapshot | null;
  remoteWidth: number;
  remoteHeight: number;
  canvasStyle: CSSProperties;
  canvasKey: number;
  statusText: string;
  keyPassthrough: boolean;
  emulateMiddleButton: boolean;
  sendMediaKeys: boolean;
  sendVolumeKeys: boolean;
  menuKey: string;
  surfaceRef: MutableRefObject<HTMLDivElement | null>;
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  cursorOverlayRef: MutableRefObject<HTMLDivElement | null>;
  cursorCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  pressedKeysRef: MutableRefObject<Set<string>>;
  onPointerSend: (
    clientX: number,
    clientY: number,
    buttons: number,
    mode?: DesktopPointerSendMode,
  ) => void;
  onWheelSend: (clientX: number, clientY: number, deltaY: number) => void;
  onKeyDownSend: (key: string) => void;
  onKeyUpSend: (key: string) => void;
  onMenuKey: () => void;
  immersive?: boolean;
};

function normalizeDesktopKey(event: KeyboardEvent<HTMLDivElement>) {
  return event.code.startsWith("Key") || event.code.startsWith("Digit")
    ? event.key
    : event.code || event.key;
}

function shouldPassDesktopKey(
  event: KeyboardEvent<HTMLDivElement>,
  keyPassthrough: boolean,
  sendMediaKeys: boolean,
  sendVolumeKeys: boolean,
  menuKey: string,
) {
  const normalizedCode = event.code.trim().toLowerCase();
  const normalizedKey = event.key.trim().toLowerCase();
  const normalizedMenuKey = menuKey.trim().toLowerCase();
  const matchesEither = (candidates: string[]) =>
    candidates.includes(normalizedCode) || candidates.includes(normalizedKey);
  if (
    normalizedMenuKey &&
    (normalizedCode === normalizedMenuKey || normalizedKey === normalizedMenuKey)
  ) {
    return false;
  }
  if (!sendVolumeKeys && matchesEither(["audiovolumemute", "audiovolumedown", "audiovolumeup"])) {
    return false;
  }
  if (!sendMediaKeys && matchesEither([
    "mediaplaypause",
    "mediastop",
    "mediatracknext",
    "mediatrackprevious",
    "launchmediaplayer",
  ])) {
    return false;
  }
  if (keyPassthrough) {
    return true;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  const key = event.key.toLowerCase();
  if (key === "tab" || key.startsWith("f")) {
    return false;
  }
  return true;
}

export function DesktopSessionSurface({
  protocol,
  sessionInteractive,
  lowPerfMode,
  snapshot,
  canvasStyle,
  canvasKey,
  statusText,
  keyPassthrough,
  emulateMiddleButton,
  sendMediaKeys,
  sendVolumeKeys,
  menuKey,
  surfaceRef,
  canvasRef,
  cursorOverlayRef,
  cursorCanvasRef,
  pressedKeysRef,
  onPointerSend,
  onWheelSend,
  onKeyDownSend,
  onKeyUpSend,
  onMenuKey,
  immersive = false,
}: DesktopSessionSurfaceProps) {
  const backdropCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const releasePointerCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture may already be released.
    }
  };

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (!sessionInteractive || !snapshot?.capabilities.pointerInput) {
        return;
      }
      event.preventDefault();
      onWheelSend(event.clientX, event.clientY, event.deltaY);
    };

    surface.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      surface.removeEventListener("wheel", handleWheel);
    };
  }, [onWheelSend, sessionInteractive, snapshot?.capabilities.pointerInput, surfaceRef]);

  useEffect(() => {
    if (!immersive) {
      return;
    }

    let frameId = 0;
    frameId = window.requestAnimationFrame(() => {
      const sourceCanvas = canvasRef.current;
      const backdropCanvas = backdropCanvasRef.current;
      const surface = surfaceRef.current;
      if (
        !sourceCanvas ||
        !backdropCanvas ||
        !surface ||
        sourceCanvas.width <= 0 ||
        sourceCanvas.height <= 0
      ) {
        return;
      }

      const surfaceRect = surface.getBoundingClientRect();
      const cssWidth = Math.max(1, Math.round(surfaceRect.width));
      const cssHeight = Math.max(1, Math.round(surfaceRect.height));
      const dpr = window.devicePixelRatio || 1;
      const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

      if (
        backdropCanvas.width !== pixelWidth ||
        backdropCanvas.height !== pixelHeight
      ) {
        backdropCanvas.width = pixelWidth;
        backdropCanvas.height = pixelHeight;
      }
      backdropCanvas.style.width = `${cssWidth}px`;
      backdropCanvas.style.height = `${cssHeight}px`;

      const context = backdropCanvas.getContext("2d");
      if (!context) {
        return;
      }

      context.save();
      context.clearRect(0, 0, pixelWidth, pixelHeight);
      context.globalAlpha = 0.66;
      context.filter = `blur(${Math.max(18, Math.round(24 * dpr))}px) saturate(0.92)`;

      const scale =
        Math.max(
          pixelWidth / sourceCanvas.width,
          pixelHeight / sourceCanvas.height,
        ) * 1.12;
      const drawWidth = sourceCanvas.width * scale;
      const drawHeight = sourceCanvas.height * scale;
      const offsetX = (pixelWidth - drawWidth) / 2;
      const offsetY = (pixelHeight - drawHeight) / 2;
      context.drawImage(sourceCanvas, offsetX, offsetY, drawWidth, drawHeight);
      context.restore();

      context.fillStyle = "rgba(0, 0, 0, 0.12)";
      context.fillRect(0, 0, pixelWidth, pixelHeight);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [canvasKey, canvasRef, immersive, snapshot?.lastFrameAt, surfaceRef]);

  return (
    <div
      ref={surfaceRef}
      tabIndex={0}
      style={{ touchAction: "none" }}
      className={cn(
        "relative outline-none",
        immersive
          ? "h-full min-h-0 overflow-hidden"
          : "min-h-[420px] overflow-hidden rounded-[32px] border border-[color:var(--theme-border-primary)] bg-[radial-gradient(circle_at_top_left,color-mix(in_srgb,var(--theme-accent)_16%,transparent),transparent_40%),color-mix(in_srgb,var(--theme-bg-secondary)_92%,transparent)]",
      )}
      onPointerDown={(event) => {
        surfaceRef.current?.focus();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture is best-effort for environments that support it.
        }
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons, emulateMiddleButton),
          "immediate",
        );
      }}
      onPointerMove={(event) =>
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons, emulateMiddleButton),
        )
      }
      onPointerUp={(event) => {
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, event.buttons, emulateMiddleButton),
          "immediate",
        );
        releasePointerCapture(event);
      }}
      onPointerCancel={(event) => {
        onPointerSend(
          event.clientX,
          event.clientY,
          mapDesktopPointerButtons(protocol, 0),
          "immediate",
        );
        releasePointerCapture(event);
      }}
      onKeyDown={(event) => {
        if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
        if (
          menuKey.trim() &&
          [event.code.trim().toLowerCase(), event.key.trim().toLowerCase()].includes(
            menuKey.trim().toLowerCase(),
          )
        ) {
          event.preventDefault();
          onMenuKey();
          return;
        }
        if (!shouldPassDesktopKey(event, keyPassthrough, sendMediaKeys, sendVolumeKeys, menuKey)) return;
        event.preventDefault();
        const key = normalizeDesktopKey(event);
        if (pressedKeysRef.current.has(key)) return;
        pressedKeysRef.current.add(key);
        onKeyDownSend(key);
      }}
      onKeyUp={(event) => {
        if (!sessionInteractive || !snapshot?.capabilities.keyboardInput) return;
        if (!shouldPassDesktopKey(event, keyPassthrough, sendMediaKeys, sendVolumeKeys, menuKey)) return;
        event.preventDefault();
        const key = normalizeDesktopKey(event);
        pressedKeysRef.current.delete(key);
        onKeyUpSend(key);
      }}
    >
      {immersive ? (
        <canvas
          ref={backdropCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
        />
      ) : null}
      <div
        className={cn(
          "relative flex h-full w-full",
          immersive
            ? "items-start justify-center overflow-hidden p-0"
            : "items-center justify-center overflow-auto p-4",
        )}
      >
        <canvas
          key={canvasKey}
          ref={canvasRef}
          className={cn(
            immersive ? "shrink-0" : "rounded-2xl shadow-[0_24px_90px_rgba(0,0,0,0.34)]",
          )}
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
          "pointer-events-none absolute left-4 rounded-full bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_78%,black)] px-3 py-2 text-xs text-[color:var(--theme-text-primary)]",
          immersive ? "top-4" : "top-4",
          lowPerfMode ? "" : "backdrop-blur",
        )}
      >
        {statusText}
      </div>
    </div>
  );
}
