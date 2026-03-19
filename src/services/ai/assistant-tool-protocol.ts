export type AIAssistantToolName = "readPageContent" | "readData" | "applyChanges";

export type AIAssistantToolRequest = {
  name: AIAssistantToolName;
  payload?: Record<string, unknown>;
  confirm?: boolean;
};

export type AIAssistantToolResponse = {
  ok: boolean;
  name: AIAssistantToolName;
  data?: unknown;
  error?: string;
  requiresConfirm?: boolean;
  preview?: string;
};

