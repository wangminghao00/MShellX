"use client";

import { invoke } from "@tauri-apps/api/core";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

type LogPayload = Record<string, unknown> | undefined;

export function logInfo(scope: string, message: string, details?: LogPayload) {
  const formatted = formatMessage(scope, message, details);
  if (details) {
    console.info(formatted, details);
  } else {
    console.info(formatted);
  }
  void writePluginInfo(formatted);
}

function formatMessage(scope: string, message: string, details?: LogPayload) {
  if (!details) {
    return `[${scope}] ${message}`;
  }
  return `[${scope}] ${message} ${safeJson(details)}`;
}

async function writePluginInfo(message: string) {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
    return;
  }

  try {
    await invoke("plugin:log|log", {
      level: 3,
      message,
      location: "frontend",
    });
  } catch {
    // Console logging already succeeded; plugin logging is best-effort.
  }
}

function safeJson(value: Record<string, unknown>) {
  try {
    return JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
}
