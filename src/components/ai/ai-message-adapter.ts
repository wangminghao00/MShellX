import type { Dispatch, SetStateAction } from "react";
import type {
  AIRunSnapshot,
  AgentRun,
  ChatMessage,
  RunRuntimeMetadata,
} from "@services/api/ai";
import type { AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";

const STREAM_ASSISTANT_ID_PREFIX = "ai-stream-assistant-";

function messageRolePriority(role: ChatMessage["role"]) {
  switch (role) {
    case "system":
      return 0;
    case "user":
      return 1;
    case "tool":
      return 2;
    case "assistant":
      return 3;
    default:
      return 4;
  }
}

function compareChatMessages(left: ChatMessage, right: ChatMessage) {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt - right.createdAt;
  }
  const leftRunId = typeof left.runId === "string" ? left.runId : "";
  const rightRunId = typeof right.runId === "string" ? right.runId : "";
  if (leftRunId && rightRunId && leftRunId === rightRunId) {
    const byRole = messageRolePriority(left.role) - messageRolePriority(right.role);
    if (byRole !== 0) {
      return byRole;
    }
  }
  const byId = left.id.localeCompare(right.id);
  if (byId !== 0) {
    return byId;
  }
  return messageRolePriority(left.role) - messageRolePriority(right.role);
}

function compareRuns(left: AgentRun, right: AgentRun) {
  if (left.updatedAt !== right.updatedAt) {
    return right.updatedAt - left.updatedAt;
  }
  if (left.createdAt !== right.createdAt) {
    return right.createdAt - left.createdAt;
  }
  return left.id.localeCompare(right.id);
}

export function sortChatMessages(list: ChatMessage[]) {
  return [...list].sort(compareChatMessages);
}

export function sortRuns(list: AgentRun[]) {
  return [...list].sort(compareRuns);
}

export function toUiMessage(message: ChatMessage): AIAssistantMessage {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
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
    return sortChatMessages([...list, message]);
  }
  return sortChatMessages(
    list.map((item, itemIndex) => (itemIndex === index ? message : item)),
  );
}

export function upsertRun(list: AgentRun[], run: AgentRun) {
  const index = list.findIndex((item) => item.id === run.id);
  if (index === -1) {
    return sortRuns([run, ...list]);
  }
  return sortRuns(list.map((item, itemIndex) => (itemIndex === index ? run : item)));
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
  setMessages((items) => {
    const streamingId = `${STREAM_ASSISTANT_ID_PREFIX}${snapshot.run.id}`;
    const withoutStreaming =
      snapshot.assistantMessage.id === streamingId
        ? items
        : items.filter((item) => item.id !== streamingId);
    const existing = items.find((item) => item.id === snapshot.assistantMessage.id);
    if (!existing) {
      return upsertMessage(withoutStreaming, snapshot.assistantMessage);
    }

    const mergedAssistant =
      existing.content.length > snapshot.assistantMessage.content.length &&
      (snapshot.run.status === "pending" || snapshot.run.status === "running") &&
      snapshot.assistantMessage.status === "running"
        ? {
            ...snapshot.assistantMessage,
            content: existing.content,
          }
        : snapshot.assistantMessage;

    return upsertMessage(withoutStreaming, mergedAssistant);
  });
}

export function upsertStreamingAssistantDelta(
  list: ChatMessage[],
  runId: string,
  delta: string,
) {
  const updated = list.map((message) =>
    message.runId === runId && message.role === "assistant"
      ? {
          ...message,
          content: `${message.content}${delta}`,
          status: "running",
        }
      : message,
  );

  if (updated.some((message) => message.runId === runId && message.role === "assistant")) {
    return sortChatMessages(updated);
  }

  return sortChatMessages([
    ...updated,
    {
      id: `${STREAM_ASSISTANT_ID_PREFIX}${runId}`,
      threadId: "local",
      runId,
      role: "assistant",
      content: delta,
      status: "running",
      context: {},
      createdAt: Date.now(),
    },
  ]);
}

export type ProviderSessionState = {
  sessionId: string;
  resumed: boolean;
  workspaceRoot: string;
  threadSessionBound: boolean;
  bindingMode: string;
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
    threadSessionBound: readRuntimeBool(run.runtimeMetadata, "threadSessionBound"),
    bindingMode: readRuntimeString(run.runtimeMetadata, "threadSessionBindingMode"),
  };
}

function readRuntimeString(metadata: RunRuntimeMetadata | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function readRuntimeBool(metadata: RunRuntimeMetadata | undefined, key: string) {
  return metadata?.[key] === true;
}
