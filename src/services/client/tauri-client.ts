import { invoke } from "@tauri-apps/api/core";

export interface RequestConfig {
  signal?: AbortSignal;
}

/**
 * Tauri invoke wrapper with error handling
 */
export async function tauriInvoke<T>(
  command: string,
  args?: Record<string, unknown>,
  config?: RequestConfig
): Promise<T> {
  if (config?.signal?.aborted) {
    throw new Error("Request aborted");
  }

  try {
    const result = await invoke<T>(command, args);
    return result;
  } catch (error) {
    console.error(`Tauri command ${command} failed:`, error);
    throw error;
  }
}
