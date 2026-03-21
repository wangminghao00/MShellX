"use client";

import { useMemo } from "react";
import { useConfigStore } from "@stores/config/use-config-store";
import { defaultLocale, messages, type Locale, type TranslateFn } from "@i18n/messages";
import { resolveLocale } from "@i18n/resolve-locale";

function resolvePath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object" && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? ""));
}

export function useI18n() {
  const language = useConfigStore((state) => state.config.language);
  const locale: Locale = resolveLocale(language);

  const t = useMemo<TranslateFn>(() => {
    return (key, params) => {
      const active = resolvePath(messages[locale], key);
      const fallback = resolvePath(messages[defaultLocale], key);
      const raw = (typeof active === "string" ? active : typeof fallback === "string" ? fallback : key) as string;
      return interpolate(raw, params);
    };
  }, [locale]);

  return {
    t,
    locale,
    isEnglish: locale === "en-US",
    isTraditionalChinese: locale === "zh-TW",
  };
}

