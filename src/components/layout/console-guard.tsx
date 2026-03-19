"use client";

import { useEffect } from "react";
import { useConfigStore } from "@stores/config/use-config-store";

const DEV_NOISE_PATTERNS = ["[Fast Refresh]", "[HMR]", "Download the React DevTools"];

export function ConsoleGuard() {
  const frontendLogsEnabled = useConfigStore((state) => state.config.frontendLogsEnabled);
  const suppressDevServerLogs = useConfigStore((state) => state.config.suppressDevServerLogs);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const originalLog = console.log;
    const originalInfo = console.info;
    const originalWarn = console.warn;
    const originalError = console.error;

    const shouldSuppress = (args: unknown[]) => {
      const message = args
        .map((item) => (typeof item === "string" ? item : item instanceof Error ? item.message : String(item)))
        .join(" ");

      if (suppressDevServerLogs && DEV_NOISE_PATTERNS.some((pattern) => message.includes(pattern))) {
        return true;
      }

      if (message.includes("Not running in Tauri environment")) {
        return true;
      }

      if (!frontendLogsEnabled) {
        return true;
      }

      return false;
    };

    console.log = (...args: unknown[]) => {
      if (shouldSuppress(args)) return;
      originalLog(...args);
    };

    console.info = (...args: unknown[]) => {
      if (shouldSuppress(args)) return;
      originalInfo(...args);
    };

    console.warn = (...args: unknown[]) => {
      if (shouldSuppress(args)) return;
      originalWarn(...args);
    };

    console.error = (...args: unknown[]) => {
      const message = args.map((item) => (typeof item === "string" ? item : String(item))).join(" ");
      if (suppressDevServerLogs && DEV_NOISE_PATTERNS.some((pattern) => message.includes(pattern))) {
        return;
      }
      originalError(...args);
    };

    return () => {
      console.log = originalLog;
      console.info = originalInfo;
      console.warn = originalWarn;
      console.error = originalError;
    };
  }, [frontendLogsEnabled, suppressDevServerLogs]);

  return null;
}
