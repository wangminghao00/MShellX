import { create } from "zustand";
import type { AppConfig } from "@models/config/schema";
import { DEFAULT_CONFIG } from "@models/config/defaults";

type ConfigState = {
  config: AppConfig;
  updateConfig: (config: Partial<AppConfig>) => void;
  replaceConfig: (config: AppConfig) => void;
  resetConfig: () => void;
};

export const useConfigStore = create<ConfigState>((set) => ({
  config: DEFAULT_CONFIG,
  updateConfig: (newConfig) =>
    set((state) => ({
      config: { ...state.config, ...newConfig },
    })),
  replaceConfig: (config) => set({ config }),
  resetConfig: () => set({ config: DEFAULT_CONFIG }),
}));
