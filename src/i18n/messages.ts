import { zhCNMessages } from "./locales/zh-CN";
import { zhTWMessages } from "./locales/zh-TW";
import { enUSMessages } from "./locales/en-US";

export type Locale = "zh-CN" | "zh-TW" | "en-US";

export const defaultLocale: Locale = "zh-CN";

export const messages = {
  "zh-CN": zhCNMessages,
  "zh-TW": zhTWMessages,
  "en-US": enUSMessages,
} as const;
