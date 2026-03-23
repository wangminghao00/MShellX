import { ensureApiSuccess, ensureApiValue, tauriInvoke } from "@services/client/tauri-client";

const AI_ASSISTANT_DRAFT_KEY = "ai-assistant";

export type AIAssistantDraftRecord = {
  draftKey: string;
  value: string;
  updatedAt: number;
  source: "ai-assistant";
};

export async function writeAIAssistantDraft(value: string): Promise<AIAssistantDraftRecord> {
  const response = await tauriInvoke<AIAssistantDraftRecord>("assistant_draft_set", {
    request: {
      draftKey: AI_ASSISTANT_DRAFT_KEY,
      value,
      source: "ai-assistant",
    },
  });
  return ensureApiValue(response);
}

export async function readAIAssistantDraft() {
  const response = await tauriInvoke<AIAssistantDraftRecord | null>("assistant_draft_get", {
    draftKey: AI_ASSISTANT_DRAFT_KEY,
  });
  return ensureApiSuccess(response);
}

export function getAIAssistantDraftStorageKey() {
  return AI_ASSISTANT_DRAFT_KEY;
}
