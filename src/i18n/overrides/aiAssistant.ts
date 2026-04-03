import { enUSAiAssistantMessages } from "../domains/aiAssistant/en-US";
import { zhCNAiAssistantMessages } from "../domains/aiAssistant/zh-CN";
import { zhTWAiAssistantMessages } from "../domains/aiAssistant/zh-TW";

export const aiAssistantLocaleOverrides = {
  "en-US": enUSAiAssistantMessages,
  "zh-CN": zhCNAiAssistantMessages,
  "zh-TW": zhTWAiAssistantMessages,
} as const;
