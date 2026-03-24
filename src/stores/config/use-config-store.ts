import { create } from "zustand";
import type { AppConfig } from "@models/config/schema";
import { DEFAULT_CONFIG } from "@models/config/defaults";
import { migrateConfigState } from "./config-migration";
import {
  getStoredAppConfig,
  markLegacyPersistedConfigSynced,
  readLegacyPersistedConfigState,
  setStoredAppConfig,
  writeLegacyPersistedConfig as writeLegacyConfigSnapshot,
} from "./config-storage";

const LEGACY_CONFIG_VERSION = 25;
const CONFIG_PERSIST_DEBOUNCE_MS = 180;

type ConfigState = {
  config: AppConfig;
  hydrated: boolean;
  hydrateConfig: () => Promise<void>;
  setConfig: (config: AppConfig) => void;
  updateConfig: (config: Partial<AppConfig>) => void;
  resetConfig: () => void;
};

type MirroredConfigSnapshot = {
  config: AppConfig;
  revision: number;
  syncedRevision: number;
};

type PendingPersistConfig = {
  config: AppConfig;
  revision: number;
};

declare global {
  interface Window {
    __MSHELLX_BOOT_CONFIG__?: Partial<AppConfig> | null;
  }
}

let hydrationPromise: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistConfig: PendingPersistConfig | null = null;
let persistInFlight = false;

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function normalizeLoadedConfig(value: unknown): AppConfig {
  const migrated = migrateConfigState({ config: value as Partial<AppConfig> }, LEGACY_CONFIG_VERSION);
  return migrated.config;
}

function readBootConfig() {
  if (
    typeof window !== "undefined" &&
    window.__MSHELLX_BOOT_CONFIG__ &&
    typeof window.__MSHELLX_BOOT_CONFIG__ === "object"
  ) {
    return normalizeLoadedConfig(window.__MSHELLX_BOOT_CONFIG__);
  }
  return null;
}

function readMirroredConfigSnapshot(): MirroredConfigSnapshot | null {
  const raw = readLegacyPersistedConfigState();
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const persisted = raw as {
    state?: unknown;
    version?: number;
    revision?: unknown;
    syncedRevision?: unknown;
  };
  const migrated = migrateConfigState(
    persisted.state,
    typeof persisted.version === "number" ? persisted.version : 0,
  );

  return {
    config: migrated.config,
    revision:
      typeof persisted.revision === "number" &&
      Number.isFinite(persisted.revision) &&
      persisted.revision > 0
        ? Math.floor(persisted.revision)
        : 0,
    syncedRevision:
      typeof persisted.syncedRevision === "number" &&
      Number.isFinite(persisted.syncedRevision) &&
      persisted.syncedRevision > 0
        ? Math.floor(persisted.syncedRevision)
        : 0,
  };
}

function getInitialConfig() {
  return DEFAULT_CONFIG;
}

function writeMirroredConfig(config: AppConfig) {
  try {
    return writeLegacyConfigSnapshot(config);
  } catch (error) {
    console.error("Persist app config mirror failed:", error);
    return null;
  }
}

async function flushPersistQueue() {
  if (!isTauriRuntime() || persistInFlight || !pendingPersistConfig) {
    return;
  }

  persistInFlight = true;

  try {
    while (pendingPersistConfig) {
      const current = pendingPersistConfig;
      pendingPersistConfig = null;

      try {
        await setStoredAppConfig(current.config);
        markLegacyPersistedConfigSynced(current.revision);
      } catch (error) {
        console.error("Persist app config failed:", error);
        if (!pendingPersistConfig) {
          pendingPersistConfig = current;
        }
        break;
      }
    }
  } finally {
    persistInFlight = false;

    if (pendingPersistConfig && persistTimer === null) {
      persistTimer = setTimeout(() => {
        persistTimer = null;
        void flushPersistQueue();
      }, CONFIG_PERSIST_DEBOUNCE_MS);
    }
  }
}

function schedulePersist(config: AppConfig) {
  const mirrored = writeMirroredConfig(config);

  if (!isTauriRuntime() || !mirrored) {
    return;
  }

  pendingPersistConfig = {
    config,
    revision: mirrored.revision,
  };

  if (persistTimer !== null) {
    clearTimeout(persistTimer);
  }

  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushPersistQueue();
  }, CONFIG_PERSIST_DEBOUNCE_MS);
}

export const useConfigStore = create<ConfigState>((set) => ({
  config: getInitialConfig(),
  hydrated: false,
  hydrateConfig: async () => {
    if (hydrationPromise) {
      return hydrationPromise;
    }

    hydrationPromise = (async () => {
      const bootConfig = readBootConfig();
      const mirrored = readMirroredConfigSnapshot();
      let nextConfig = bootConfig ?? mirrored?.config ?? DEFAULT_CONFIG;

      if (isTauriRuntime()) {
        try {
          const stored = await getStoredAppConfig();
          const storedConfig =
            stored && typeof stored === "object" ? normalizeLoadedConfig(stored) : null;
          const hasUnsyncedMirror =
            mirrored !== null && mirrored.revision > mirrored.syncedRevision;

          if (hasUnsyncedMirror && mirrored) {
            nextConfig = mirrored.config;
            await setStoredAppConfig(nextConfig);
            markLegacyPersistedConfigSynced(mirrored.revision);
          } else if (storedConfig) {
            nextConfig = storedConfig;
            const persistedMirror = writeMirroredConfig(nextConfig);
            if (persistedMirror) {
              markLegacyPersistedConfigSynced(persistedMirror.revision);
            }
          } else if (mirrored) {
            nextConfig = mirrored.config;
            await setStoredAppConfig(nextConfig);
            markLegacyPersistedConfigSynced(mirrored.revision);
          }
        } catch (error) {
          console.error("Load app config failed:", error);
          if (mirrored) {
            nextConfig = mirrored.config;
          }
        }
      }

      set({
        config: nextConfig,
        hydrated: true,
      });
    })().finally(() => {
      hydrationPromise = null;
    });

    return hydrationPromise;
  },
  setConfig: (config) => {
    set({ config });
    schedulePersist(config);
  },
  updateConfig: (patch) =>
    set((state) => {
      const nextConfig = { ...state.config, ...patch };
      schedulePersist(nextConfig);
      return {
        config: nextConfig,
      };
    }),
  resetConfig: () => {
    set({ config: DEFAULT_CONFIG });
    schedulePersist(DEFAULT_CONFIG);
  },
}));
