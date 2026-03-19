import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppConfig } from "@models/config/schema";
import { DEFAULT_CONFIG } from "@models/config/defaults";
import { migrateConfigState } from "./config-migration";

type ConfigState = {
  config: AppConfig;
  updateConfig: (config: Partial<AppConfig>) => void;
  resetConfig: () => void;
};

export const useConfigStore = create<ConfigState>()(
  persist(
    (set) => ({
      config: DEFAULT_CONFIG,
      updateConfig: (newConfig) =>
        set((state) => ({
          config: { ...state.config, ...newConfig },
        })),
      resetConfig: () => set({ config: DEFAULT_CONFIG }),
    }),
    {
      name: "mshellx-config",
      version: 22,
      migrate: migrateConfigState,
    },
  ),
);
