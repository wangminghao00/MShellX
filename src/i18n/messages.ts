import { zhCNMessages } from "./locales/zh-CN";
import { zhTWMessages } from "./locales/zh-TW";
import { enUSMessages } from "./locales/en-US";
import { localeOverrides } from "./locale-overrides";

export type Locale = "zh-CN" | "zh-TW" | "en-US";
export type TranslateFn = (
  key: string,
  params?: Record<string, string | number>
) => string;

export const defaultLocale: Locale = "zh-CN";

type MessageBranch = Record<string, unknown>;

function isPlainObject(value: unknown): value is MessageBranch {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function deepMerge(base: unknown, override: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(override)) {
    return override ?? base;
  }

  const next: MessageBranch = { ...base };
  for (const key of Object.keys(override)) {
    next[key] = key in next ? deepMerge(next[key], override[key]) : override[key];
  }
  return next;
}

export const messages = {
  "zh-CN": deepMerge(zhCNMessages, localeOverrides["zh-CN"]),
  "zh-TW": deepMerge(zhTWMessages, localeOverrides["zh-TW"]),
  "en-US": deepMerge(enUSMessages, localeOverrides["en-US"]),
} as const;
