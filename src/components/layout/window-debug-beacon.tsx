"use client";

import { useEffect } from "react";

type DebugPayload = {
  source: string;
  message: string;
  href?: string;
  label?: string | null;
  data?: Record<string, unknown>;
};

async function emitWindowDebug(
  message: string,
  data?: Record<string, unknown>,
) {
  if (
    process.env.NODE_ENV !== "development" ||
    typeof window === "undefined" ||
    !("__TAURI_INTERNALS__" in window)
  ) {
    return;
  }

  try {
    const [{ emit }, { getCurrentWebviewWindow }] = await Promise.all([
      import("@tauri-apps/api/event"),
      import("@tauri-apps/api/webviewWindow"),
    ]);
    const payload: DebugPayload = {
      source: "window-beacon",
      message,
      href: window.location.href,
      label: getCurrentWebviewWindow().label,
      data,
    };
    await emit("mshellx://workspace-window-debug", payload);
  } catch {
    // Debug-only signal.
  }
}

export function WindowDebugBeacon() {
  useEffect(() => {
    void emitWindowDebug("mounted", {
      readyState: document.readyState,
      visibilityState: document.visibilityState,
    });

    const handleBeforeUnload = () => {
      void emitWindowDebug("beforeunload", {
        visibilityState: document.visibilityState,
      });
    };
    const handlePageHide = () => {
      void emitWindowDebug("pagehide", {
        visibilityState: document.visibilityState,
      });
    };
    const handleVisibilityChange = () => {
      void emitWindowDebug("visibilitychange", {
        visibilityState: document.visibilityState,
      });
    };
    const handleFocus = () => {
      void emitWindowDebug("focus");
    };
    const handleBlur = () => {
      void emitWindowDebug("blur");
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void emitWindowDebug("unmounted", {
        visibilityState: document.visibilityState,
      });
    };
  }, []);

  return null;
}
