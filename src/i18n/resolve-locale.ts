import { defaultLocale, messages, type Locale } from "./messages";

export function resolveLocale(language: string | null | undefined): Locale {
  return language && language in messages ? (language as Locale) : defaultLocale;
}
