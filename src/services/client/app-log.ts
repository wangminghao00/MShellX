"use client";

import { invoke } from "@tauri-apps/api/core";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __MSHELLX_DEBUG_PLUGIN_LOG__?: boolean;
  }
}

type LogPayload = Record<string, unknown> | undefined;

export function logInfo(scope: string, message: string, details?: LogPayload) {
  const formatted = formatMessage(scope, message, details);
  if (details) console.info(formatted, details);
  else console.info(formatted);
  void writePluginLog(3, formatted);
}

export function logDebug(scope: string, message: string, details?: LogPayload) {
  const formatted = formatMessage(scope, message, details);
  if (details) console.debug(formatted, details);
  else console.debug(formatted);
  void writePluginLog(4, formatted);
}

function formatMessage(scope: string, message: string, details?: LogPayload) {
  if (!details) {
    return `[${scope}] ${message}`;
  }
  return `[${scope}] ${message} ${safeJson(details)}`;
}

async function writePluginLog(level: number, message: string) {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
    return;
  }
  if (level >= 4 && !isPluginDebugLogEnabled()) {
    return;
  }

  try {
    await invoke("plugin:log|log", {
      level,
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

function isPluginDebugLogEnabled() {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    if (window.__MSHELLX_DEBUG_PLUGIN_LOG__ === true) {
      return true;
    }
    return window.localStorage.getItem("MSHELLX_DEBUG_PLUGIN_LOG") === "1";
  } catch {
    return false;
  }
}
