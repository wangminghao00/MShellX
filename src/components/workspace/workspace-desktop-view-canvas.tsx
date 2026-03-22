"use client";

import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import { cn } from "@utils/cn";

type WorkspaceDesktopViewCanvasProps = {
  lowPerfMode: boolean;
  text: {
    waiting: string;
  };
  sessionInteractive: boolean;
  statusMessage: string;
  statusFallback: string;
  canvasStyle: CSSProperties;
  surfaceRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  cursorOverlayRef: RefObject<HTMLDivElement | null>;
  cursorCanvasRef: RefObject<HTMLCanvasElement | null>;
  onMouseDown: (event: React.MouseEvent<HTMLDivElement>) => void;
  onMouseMove: (event: React.MouseEvent<HTMLDivElement>) => void;
  onMouseUp: (event: React.MouseEvent<HTMLDivElement>) => void;
  onWheel: (event: React.WheelEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onKeyUp: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
};

export function WorkspaceDesktopViewCanvas({
  lowPerfMode,
  text,
  sessionInteractive,
  statusMessage,
  statusFallback,
  canvasStyle,
  surfaceRef,
  canvasRef,
  cursorOverlayRef,
  cursorCanvasRef,
  onMouseDown,
  onMouseMove,
  onMouseUp,
  onWheel,
  onKeyDown,
  onKeyUp,
}: WorkspaceDesktopViewCanvasProps) {
  return (
    <div
      ref={surfaceRef}
      tabIndex={0}
      className="relative min-h-[420px] overflow-hidden rounded-[32px] border border-[color:var(--theme-border-primary)] bg-[radial-gradient(circle_at_top_left,color-mix(in_srgb,var(--theme-accent)_16%,transparent),transparent_40%),color-mix(in_srgb,var(--theme-bg-secondary)_92%,transparent)] outline-none"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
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
        {statusMessage || (!sessionInteractive ? text.waiting : statusFallback)}
      </div>
    </div>
  );
}
