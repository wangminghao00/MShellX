import { writeBrowserJson } from "@services/client/browser-storage";

const AI_ASSISTANT_DRAFT_STORAGE_KEY = "mshellx-ai-draft";

export type AIAssistantDraftRecord = {
  value: string;
  updatedAt: number;
  source: "ai-assistant";
};

export function writeAIAssistantDraft(value: string): AIAssistantDraftRecord {
  const record: AIAssistantDraftRecord = {
    value,
    updatedAt: Date.now(),
    source: "ai-assistant",
  };
  writeBrowserJson(AI_ASSISTANT_DRAFT_STORAGE_KEY, record);
  return record;
}

export function getAIAssistantDraftStorageKey() {
  return AI_ASSISTANT_DRAFT_STORAGE_KEY;
}
