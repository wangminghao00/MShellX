import type { AppConfig } from "@models/config/schema";

type AppLocale = AppConfig["language"];

let runtimeLocale: AppLocale = "zh-CN";

export function getRuntimeLocale(): AppLocale {
  return runtimeLocale;
}

export function setRuntimeLocale(locale: AppLocale) {
  runtimeLocale = locale;
}
