import type { AppConfig } from "@models/config/schema";
import { useConfigStore } from "./use-config-store";

export function getAppConfig(): AppConfig {
  return useConfigStore.getState().config;
}

export function updateAppConfig(patch: Partial<AppConfig>) {
  useConfigStore.getState().updateConfig(patch);
}
