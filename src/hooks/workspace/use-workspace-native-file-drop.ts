"use client";

import { useEffect } from "react";

type DragPosition = {
  x: number;
  y: number;
};

type UseWorkspaceNativeFileDropArgs = {
  enabled: boolean;
  onHover: (args: { paths?: string[]; position: DragPosition }) => void;
  onLeave: () => void;
  onDrop: (args: { paths: string[]; position: DragPosition }) => void;
};

function toCssPosition(position: { x: number; y: number }): DragPosition {
  const scale = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  return {
    x: position.x / scale,
    y: position.y / scale,
  };
}

export function useWorkspaceNativeFileDrop({
  enabled,
  onHover,
  onLeave,
  onDrop,
}: UseWorkspaceNativeFileDropArgs) {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        unlisten = await getCurrentWindow().onDragDropEvent((event) => {
          if (cancelled) {
            return;
          }

          const payload = event.payload;
          if (payload.type === "leave") {
            onLeave();
            return;
          }

          if (payload.type === "enter" || payload.type === "over") {
            onHover({
              paths: "paths" in payload ? payload.paths : undefined,
              position: toCssPosition(payload.position),
            });
            return;
          }

          if (payload.type === "drop") {
            onDrop({
              paths: payload.paths,
              position: toCssPosition(payload.position),
            });
          }
        });
      } catch {
        // Not in Tauri runtime or unsupported current platform.
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled, onDrop, onHover, onLeave]);
}
