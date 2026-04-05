import type { Dispatch, SetStateAction } from "react";
import type { TranslateFn } from "@i18n/messages";
import type {
  AIRunSnapshot,
  AgentRun,
  ChatMessage,
  RunRuntimeMetadata,
} from "@services/api/ai";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";

export function translateKnownAIMessage(text: string, t: TranslateFn): string | null {
  if (text === "No enabled AI provider is configured") {
    return t("aiAssistant.errorNoChatProvider");
  }
  if (text === "No enabled embedding provider is configured") {
    return t("aiAssistant.errorNoEmbeddingProvider");
  }
  if (text === "Apply Changes needs a concrete local action") {
    return t("aiAssistant.errorApplyChangesTarget");
  }
  if (text === "All AI providers failed") {
    return t("aiAssistant.errorAllChatProvidersFailed", {
      message: t("aiAssistant.statusUnknown"),
    });
  }
  if (text.startsWith("Unknown AI provider `")) {
    return t("aiAssistant.errorProviderProfileMissing");
  }

  const disabledProviderMatch = text.match(/^AI provider `(.+?)` is disabled$/);
  if (disabledProviderMatch) {
    return t("aiAssistant.errorProviderDisabled", {
      name: disabledProviderMatch[1],
    });
  }

  if (
    text.startsWith("Parse Codex config.toml failed:") ||
    text.startsWith("Codex config.toml is missing ")
  ) {
    return t("aiAssistant.errorCodexConfigInvalid", {
      message: text,
    });
  }
  if (
    text.startsWith("Parse Codex auth.json failed:") ||
    text === "Codex auth.json must be a JSON object"
  ) {
    return t("aiAssistant.errorCodexAuthInvalid", {
      message: text,
    });
  }
  if (text === "Codex auth is not configured in ~/.codex/auth.json") {
    return t("aiAssistant.errorCodexAuthMissing");
  }
  if (text === "Codex CLI is unavailable. Please verify `codex --version`.") {
    return t("aiAssistant.errorCodexCliUnavailable");
  }
  if (text === "Codex MCP bridge is not registered in ~/.codex/config.toml") {
    return t("aiAssistant.errorCodexMcpBridgeMissing");
  }
  if (text.startsWith("Spawn Codex app-server process failed:")) {
    return t("aiAssistant.errorCodexSpawnFailed", {
      message: text,
    });
  }
  if (text.startsWith("Codex app-server")) {
    return t("aiAssistant.errorCodexExecutionFailed", {
      message: text,
    });
  }
  if (text.startsWith("Spawn Codex CLI process failed:")) {
    return t("aiAssistant.errorCodexSpawnFailed", {
      message: text,
    });
  }
  if (text.startsWith("Codex execution failed")) {
    return t("aiAssistant.errorCodexExecutionFailed", {
      message: text,
    });
  }
  if (text.startsWith("Codex session resume failed")) {
    return t("aiAssistant.errorCodexResumeFailed", {
      message: text,
    });
  }

  return null;
}

export function localizeAIMessageText(text: string, t: TranslateFn) {
  const normalized = text.trim();
  return translateKnownAIMessage(normalized, t) ?? text;
}

export function toUiMessage(message: ChatMessage, t: TranslateFn): AIAssistantMessage {
  return {
    id: message.id,
    role: message.role,
    content: localizeAIMessageText(message.content, t),
    createdAt: message.createdAt,
    status:
      message.status === "pending" ||
      message.status === "running" ||
      message.status === "error" ||
      message.status === "done"
        ? message.status
        : "done",
  };
}

export function upsertMessage(list: ChatMessage[], message: ChatMessage) {
  const index = list.findIndex((item) => item.id === message.id);
  if (index === -1) {
    return [...list, message].sort((left, right) => left.createdAt - right.createdAt);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? message : item));
}

export function upsertRun(list: AgentRun[], run: AgentRun) {
  const index = list.findIndex((item) => item.id === run.id);
  if (index === -1) {
    return [run, ...list].sort((left, right) => right.createdAt - left.createdAt);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? run : item));
}

export function createClientMessage(
  role: ChatMessage["role"],
  content: string,
  status: string,
  runId?: string | null,
): ChatMessage {
  return {
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `ai-local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    threadId: "local",
    runId: runId ?? null,
    role,
    content,
    status,
    context: {},
    createdAt: Date.now(),
  };
}

export function applyRunSnapshot(
  snapshot: AIRunSnapshot,
  setRuns: Dispatch<SetStateAction<AgentRun[]>>,
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
) {
  setRuns((items) => upsertRun(items, snapshot.run));
  setMessages((items) => upsertMessage(items, snapshot.assistantMessage));
}

export type ProviderSessionState = {
  sessionId: string;
  resumed: boolean;
  workspaceRoot: string;
  mcpBridgeState: string;
};

export function deriveProviderSessionState(run: AgentRun | null): ProviderSessionState | null {
  if (!run) {
    return null;
  }
  const sessionId = readRuntimeString(run.runtimeMetadata, "codexSessionId");
  if (!sessionId) {
    return null;
  }
  return {
    sessionId,
    resumed: readRuntimeBool(run.runtimeMetadata, "sessionResumed"),
    workspaceRoot: readRuntimeString(run.runtimeMetadata, "workspaceRoot"),
    mcpBridgeState: readRuntimeString(run.runtimeMetadata, "mcpBridgeState"),
  };
}

function readRuntimeString(metadata: RunRuntimeMetadata | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function readRuntimeBool(metadata: RunRuntimeMetadata | undefined, key: string) {
  return metadata?.[key] === true;
}
