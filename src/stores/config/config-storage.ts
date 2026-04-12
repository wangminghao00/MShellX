import type { AppConfig } from "@models/config/schema";
import { ensureApiSuccess, ensureApiValue, tauriInvoke } from "@services/client/tauri-client";

const LEGACY_CONFIG_STORAGE_KEY = "mshellx-config";
const LEGACY_CONFIG_VERSION = 25;
const SUPPORTED_LOCALES = new Set(["zh-CN", "zh-TW", "en-US"]);

type PersistedConfigEnvelope = {
  state?: {
    config?: unknown;
  } | unknown;
  version?: unknown;
  revision?: unknown;
  syncedRevision?: unknown;
};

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

function normalizeRevision(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function readPersistedEnvelope() {
  const raw = readBrowserJson(LEGACY_CONFIG_STORAGE_KEY);
  if (!raw || typeof raw !== "object") {
    return null;
  }
  return raw as PersistedConfigEnvelope;
}

function writePersistedEnvelope(envelope: PersistedConfigEnvelope) {
  writeBrowserJson(LEGACY_CONFIG_STORAGE_KEY, envelope);
}

function resolveStorageLocale() {
  if (typeof document !== "undefined") {
    const locale = document.documentElement.lang.trim();
    if (SUPPORTED_LOCALES.has(locale)) {
      return locale;
    }
  }

  const envelope = readPersistedEnvelope();
  const language =
    envelope?.state &&
    typeof envelope.state === "object" &&
    "config" in envelope.state &&
    envelope.state.config &&
    typeof envelope.state.config === "object" &&
    "language" in envelope.state.config
      ? (envelope.state.config.language as string)
      : "";

  if (SUPPORTED_LOCALES.has(language)) {
    return language;
  }

  return "zh-CN";
}

export async function getStoredAppConfig() {
  if (!isTauriRuntime()) {
    return null;
  }
  const response = await tauriInvoke<AppConfig | null>("config_get", {
    locale: resolveStorageLocale(),
  });
  return ensureApiSuccess(response);
}

export async function setStoredAppConfig(config: AppConfig) {
  if (!isTauriRuntime()) {
    return config;
  }
  const response = await tauriInvoke<AppConfig>("config_set", {
    config,
    locale: resolveStorageLocale(),
  });
  return ensureApiValue(response);
}

export async function saveTerminalBackgroundImage(dataUrl: string) {
  if (!isTauriRuntime()) {
    return null;
  }
  const response = await tauriInvoke<string>("terminal_background_image_save", {
    payload: {
      dataUrl,
    },
  });
  return ensureApiValue(response);
}

export function readLegacyPersistedConfigState() {
  return readBrowserJson(LEGACY_CONFIG_STORAGE_KEY);
}

export function writeLegacyPersistedConfig(config: AppConfig) {
  const current = readPersistedEnvelope();
  const revision = normalizeRevision(current?.revision) + 1;
  const syncedRevision = normalizeRevision(current?.syncedRevision);

  writePersistedEnvelope({
    state: { config },
    version: LEGACY_CONFIG_VERSION,
    revision,
    syncedRevision,
  });

  return {
    revision,
    syncedRevision,
  };
}

export function markLegacyPersistedConfigSynced(revision: number) {
  const current = readPersistedEnvelope();
  if (!current) {
    return;
  }

  writePersistedEnvelope({
    ...current,
    version: LEGACY_CONFIG_VERSION,
    revision: Math.max(normalizeRevision(current.revision), revision),
    syncedRevision: Math.max(normalizeRevision(current.syncedRevision), revision),
  });
}

export function clearLegacyPersistedConfig() {
  removeBrowserStorage(LEGACY_CONFIG_STORAGE_KEY);
}
