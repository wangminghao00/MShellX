import type { AppConfig } from "@models/config/schema";
import { invoke } from "@tauri-apps/api/core";

const LEGACY_CONFIG_STORAGE_KEY = "mshellx-config";
const LEGACY_CONFIG_VERSION = 25;

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function ensureBrowserStorage() {
  if (typeof window === "undefined") {
    throw new Error("Browser storage is unavailable in current runtime.");
  }
  return window.localStorage;
}

function readBrowserJson(key: string): unknown {
  try {
    const raw = ensureBrowserStorage().getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeBrowserJson(key: string, value: unknown) {
  ensureBrowserStorage().setItem(key, JSON.stringify(value));
}

function removeBrowserStorage(key: string) {
  ensureBrowserStorage().removeItem(key);
}

export async function getStoredAppConfig() {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<AppConfig | null>("config_get", { locale: "zh-CN" });
}

export async function setStoredAppConfig(config: AppConfig) {
  if (!isTauriRuntime()) {
    writeLegacyPersistedConfig(config);
    return config;
  }
  return invoke<AppConfig>("config_set", { config, locale: "zh-CN" });
}

export function readLegacyPersistedConfigState() {
  return readBrowserJson(LEGACY_CONFIG_STORAGE_KEY);
}

export function writeLegacyPersistedConfig(config: AppConfig) {
  writeBrowserJson(LEGACY_CONFIG_STORAGE_KEY, {
    state: { config },
    version: LEGACY_CONFIG_VERSION,
  });
}

export function clearLegacyPersistedConfig() {
  removeBrowserStorage(LEGACY_CONFIG_STORAGE_KEY);
}
