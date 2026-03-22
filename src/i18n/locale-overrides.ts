import { zhCnLocaleOverrides } from "./locale-overrides/zh-cn";
import { zhTwLocaleOverrides } from "./locale-overrides/zh-tw";
import { enUsLocaleOverrides } from "./locale-overrides/en-us";

export const localeOverrides = {
  "zh-CN": zhCnLocaleOverrides,
  "zh-TW": zhTwLocaleOverrides,
  "en-US": enUsLocaleOverrides,
} as const;
