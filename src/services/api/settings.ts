import type { AppConfig } from "@models/config";
import { ensureApiValue, tauriInvoke } from "@services/client/tauri-client";

export function getAppConfigSnapshot() {
  return tauriInvoke<unknown>("settings_get_app_config");
}

export function saveAppConfigSnapshot(config: AppConfig) {
  return tauriInvoke<unknown>("settings_save_app_config", { value: config });
}

export async function loadNormalizedAppConfig(
  normalize: (raw: unknown) => AppConfig,
): Promise<AppConfig> {
  return normalize(ensureApiValue(await getAppConfigSnapshot()) ?? {});
}
