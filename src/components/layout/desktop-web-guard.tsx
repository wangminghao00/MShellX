"use client";

import { useEffect } from "react";

const BLOCKED_SHORTCUTS = new Set(["f12"]);
const BLOCKED_CTRL_SHORTCUTS = new Set(["u"]);
const BLOCKED_CTRL_SHIFT_SHORTCUTS = new Set(["i", "j", "c"]);

function isDesktopProductionRuntime() {
  if (typeof window === "undefined") {
    return false;
  }

  return process.env.NODE_ENV === "production" && "__TAURI_INTERNALS__" in window;
}

export function DesktopWebGuard() {
  useEffect(() => {
    if (!isDesktopProductionRuntime()) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (BLOCKED_SHORTCUTS.has(key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.ctrlKey && event.shiftKey && BLOCKED_CTRL_SHIFT_SHORTCUTS.has(key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (event.ctrlKey && !event.shiftKey && BLOCKED_CTRL_SHORTCUTS.has(key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("contextmenu", handleContextMenu, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("contextmenu", handleContextMenu, true);
    };
  }, []);

  return null;
}
