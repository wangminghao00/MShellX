import { create } from "zustand";
import type { AppConfig } from "@models/config/schema";
import { DEFAULT_CONFIG } from "@models/config/defaults";
import { migrateConfigState } from "./config-migration";
import {
  clearLegacyPersistedConfig,
  getStoredAppConfig,
  readLegacyPersistedConfigState,
  setStoredAppConfig,
  writeLegacyPersistedConfig as writeLegacyConfigSnapshot,
} from "./config-storage";

const LEGACY_CONFIG_VERSION = 25;

type ConfigState = {
  config: AppConfig;
  hydrated: boolean;
  hydrateConfig: () => Promise<void>;
  setConfig: (config: AppConfig) => void;
  updateConfig: (config: Partial<AppConfig>) => void;
  resetConfig: () => void;
};

let hydrationPromise: Promise<void> | null = null;

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function normalizeLoadedConfig(value: unknown): AppConfig {
  const migrated = migrateConfigState({ config: value as Partial<AppConfig> }, LEGACY_CONFIG_VERSION);
  return migrated.config;
}

function readLegacyPersistedConfig() {
  const raw = readLegacyPersistedConfigState();
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const persisted = raw as { state?: unknown; version?: number };
  const migrated = migrateConfigState(
    persisted.state,
    typeof persisted.version === "number" ? persisted.version : 0,
  );
  return migrated.config;
}

function writeLegacyPersistedConfig(config: AppConfig) {
  writeLegacyConfigSnapshot(config);
}

async function persistConfig(config: AppConfig) {
  if (isTauriRuntime()) {
    await setStoredAppConfig(config);
    return;
  }
  writeLegacyPersistedConfig(config);
}

export const useConfigStore = create<ConfigState>((set) => ({
  config: DEFAULT_CONFIG,
  hydrated: false,
  hydrateConfig: async () => {
    if (hydrationPromise) {
      return hydrationPromise;
    }

    hydrationPromise = (async () => {
      let nextConfig = DEFAULT_CONFIG;

      if (isTauriRuntime()) {
        try {
          const stored = await getStoredAppConfig();
          if (stored && typeof stored === "object") {
            nextConfig = normalizeLoadedConfig(stored);
          } else {
            const legacy = readLegacyPersistedConfig();
            if (legacy) {
              nextConfig = legacy;
              await setStoredAppConfig(nextConfig);
            }
          }
          clearLegacyPersistedConfig();
        } catch (error) {
          console.error("Load app config failed:", error);
          const legacy = readLegacyPersistedConfig();
          if (legacy) {
            nextConfig = legacy;
          }
        }
      } else {
        const legacy = readLegacyPersistedConfig();
        if (legacy) {
          nextConfig = legacy;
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
    void persistConfig(config).catch((error) => {
      console.error("Persist app config failed:", error);
    });
  },
  updateConfig: (patch) =>
    set((state) => {
      const nextConfig = { ...state.config, ...patch };
      void persistConfig(nextConfig).catch((error) => {
        console.error("Persist app config failed:", error);
      });
      return {
        config: nextConfig,
      };
    }),
  resetConfig: () => {
    set({ config: DEFAULT_CONFIG });
    void persistConfig(DEFAULT_CONFIG).catch((error) => {
      console.error("Persist app config failed:", error);
    });
  },
}));
