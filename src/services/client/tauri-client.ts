import { invoke } from "@tauri-apps/api/core";

export interface RequestConfig {
  signal?: AbortSignal;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

export type ApiResponse<T> = {
  code: number;
  data: {
    value: T | null;
  };
  msg: string;
};

function buildInvokeArgs(args?: Record<string, unknown>) {
  const locale = resolveRequestLocale();
  if (!args) {
    return { locale };
  }
  return { ...args, locale };
}

function resolveRequestLocale() {
  if (typeof document === "undefined") {
    return "zh-CN";
  }
  const locale = document.documentElement.lang.trim();
  if (locale === "zh-TW" || locale === "en-US" || locale === "zh-CN") {
    return locale;
  }
  return "zh-CN";
}

export function isApiSuccess<T>(response: ApiResponse<T>) {
  return response.code === 0;
}

export function ensureApiSuccess<T>(response: ApiResponse<T>) {
  if (!isApiSuccess(response)) {
    throw new Error(response.msg || `API error ${response.code}`);
  }
  return response.data.value;
}

export function ensureApiValue<T>(response: ApiResponse<T>) {
  const value = ensureApiSuccess(response);
  if (value === null) {
    throw new Error("API response data is empty");
  }
  return value;
}

export function ensureApiArray<T>(response: ApiResponse<T[]>) {
  return ensureApiSuccess(response) ?? [];
}

/**
 * Tauri invoke wrapper with unified API envelope.
 */
export async function tauriInvoke<T>(
  command: string,
  args?: Record<string, unknown>,
  config?: RequestConfig
): Promise<ApiResponse<T>> {
  if (config?.signal?.aborted) {
    throw new Error("Request aborted");
  }

  try {
    const result = await invoke<ApiResponse<T>>(command, buildInvokeArgs(args));
    return result;
  } catch (error) {
    console.error(`Tauri command ${command} failed:`, error);
    throw error;
  }
}
