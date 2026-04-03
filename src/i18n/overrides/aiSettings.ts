import { enUSAiSettingsMessages } from "../domains/aiSettings/en-US";
import { zhCNAiSettingsMessages } from "../domains/aiSettings/zh-CN";
import { zhTWAiSettingsMessages } from "../domains/aiSettings/zh-TW";

export const aiSettingsLocaleOverrides = {
  "en-US": enUSAiSettingsMessages,
  "zh-CN": zhCNAiSettingsMessages,
  "zh-TW": zhTWAiSettingsMessages,
} as const;
