import { tauriInvoke } from "@services/client/tauri-client";

export type ProviderKind = "codex" | "claudeCode" | "local";
export type VectorStoreKind = "qdrant";
export type KnowledgeSourceKind =
  | "localPath"
  | "remotePath"
  | "scripts"
  | "tasks"
  | "connections";
export type KnowledgeJobStatus =
  | "pending"
  | "running"
  | "indexed"
  | "degraded"
  | "failed"
  | "canceled";
export type AgentRunStatus = "pending" | "running" | "succeeded" | "failed" | "canceled";
export type AgentStepStatus = AgentRunStatus;
export type ChatTaskHint = "code" | "general";
export type ChatProviderMode = "auto" | "explicit";

export type ProviderProfile = {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  defaultEmbeddingModel: string;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  secretRef: string;
  hasSecret: boolean;
  config: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
};

export type ProviderProfileInput = {
  id?: string | null;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  defaultEmbeddingModel?: string;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  apiKey?: string | null;
  config?: Record<string, unknown>;
};

export type CodexConfig = {
  providerName: string;
  codexHome: string;
  configPath: string;
  authPath: string;
  configToml: string;
  authJson: string;
  cliPath: string;
  cliVersion: string;
  cliAvailable: boolean;
  model: string;
  modelOptions: string[];
  modelReasoningEffort: string;
  modelProvider: string;
  defaultProfile: string;
  sandboxMode: string;
  approvalPolicy: string;
  authConfigured: boolean;
  loadError: string;
};

export type CodexConfigInput = {
  providerName: string;
  configToml: string;
  authJson: string;
};

export type CodexConfigFormPatch = {
  providerName: string;
  model: string;
  modelReasoningEffort: string;
  sandboxMode: string;
  approvalPolicy: string;
  profile: string;
};

export type CodexConfigTomlPatchInput = {
  configToml: string;
  formPatch: CodexConfigFormPatch;
};

export type VectorStoreProfile = {
  id: string;
  name: string;
  kind: VectorStoreKind;
  baseUrl: string;
  collectionName: string;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  secretRef: string;
  hasSecret: boolean;
  config: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
};

export type VectorStoreProfileInput = {
  id?: string | null;
  name: string;
  kind: VectorStoreKind;
  baseUrl: string;
  collectionName: string;
  enabled: boolean;
  timeoutMs: number;
  maxRetries: number;
  apiKey?: string | null;
  config?: Record<string, unknown>;
};

export type KnowledgeSource = {
  id: string;
  name: string;
  kind: KnowledgeSourceKind;
  location: string;
  connectionId?: string | null;
  sessionId?: string | null;
  enabled: boolean;
  status: string;
  config: Record<string, unknown>;
  lastIndexedAt?: number | null;
  createdAt: number;
  updatedAt: number;
};

export type KnowledgeSourceInput = {
  id?: string | null;
  name: string;
  kind: KnowledgeSourceKind;
  location: string;
  connectionId?: string | null;
  sessionId?: string | null;
  enabled: boolean;
  config?: Record<string, unknown>;
};

export type IngestionJob = {
  id: string;
  sourceId: string;
  status: KnowledgeJobStatus;
  step: string;
  message: string;
  processedDocuments: number;
  processedChunks: number;
  createdAt: number;
  updatedAt: number;
};

export type ChatThread = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatMessage = {
  id: string;
  threadId: string;
  runId?: string | null;
  role: "system" | "user" | "assistant" | "tool" | string;
  content: string;
  status: string;
  context: unknown;
  createdAt: number;
};

export type PageContextSnapshot = {
  pageId: string;
  pagePath: string;
  pageTitle: string;
  summary: string;
  activeSessionId?: string | null;
  selectedEntity?: unknown;
  activeTarget?: unknown;
  availableActions?: PageActionDescriptor[];
  contextVersion?: string;
  data?: unknown;
};

export type PageActionDescriptor = {
  key: string;
  title: string;
  description?: string;
  mutating?: boolean;
};

export type PageActionRequest = {
  runId: string;
  actionId: string;
  pageId: string;
  actionKey: string;
  title: string;
  payload: unknown;
  mutating: boolean;
  requiresConfirmation: boolean;
};

export type PageActionResult = {
  runId: string;
  actionId: string;
  status: string;
  output?: unknown;
  error?: string;
  pageContext: PageContextSnapshot;
  pageSwitched?: {
    fromPageId: string;
    fromPagePath: string;
    toPageId: string;
    toPagePath: string;
  } | null;
};

export type ProviderSnapshot = {
  providerId?: string | null;
  providerKind?: ProviderKind | null;
  modelSnapshot: string;
  reasoningSnapshot: string;
};

export type RunRuntimeMetadata = Record<string, unknown> & {
  codexSessionId?: string;
  sessionResumed?: boolean;
  workspaceRoot?: string;
  threadSessionBound?: boolean;
  threadSessionBindingMode?: string;
  effectiveModel?: string;
  effectiveReasoningEffort?: string;
  effectiveSandboxMode?: string;
  effectiveApprovalPolicy?: string;
  codexConfigHash?: string;
  codexLoopStepCount?: number;
};

export type AgentRun = {
  id: string;
  threadId: string;
  status: AgentRunStatus;
  question: string;
  answer: string;
  error: string;
  pageContext: PageContextSnapshot;
  providerSnapshot: ProviderSnapshot;
  runtimeMetadata: RunRuntimeMetadata;
  taskHint: ChatTaskHint;
  createdAt: number;
  updatedAt: number;
};

export type AgentStep = {
  id: string;
  runId: string;
  stepOrder: number;
  stepType: string;
  title: string;
  status: AgentStepStatus;
  detail: string;
  input: unknown;
  output: unknown;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number | null;
};

export type ToolCallRecord = {
  id: string;
  runId: string;
  stepId: string;
  toolName: string;
  status: string;
  input: unknown;
  output: unknown;
  createdAt: number;
  updatedAt: number;
};

export type RunEvent = {
  id: string;
  runId: string;
  seq: number;
  category: string;
  title: string;
  detail: string;
  data: unknown;
  createdAt: number;
};

export type AIStreamStartRequest = {
  threadId?: string | null;
  createNewThread?: boolean;
  message: string;
  pageContext: PageContextSnapshot;
  providerId?: string | null;
  providerMode?: ChatProviderMode | null;
  model?: string | null;
  reasoningEffort?: string | null;
  taskHint?: ChatTaskHint;
};

export type AIStreamSession = {
  runId: string;
  slotId: string;
  sessionId: string;
  lastSeq: number;
};

export type AIStreamStartResult = {
  thread: ChatThread;
  run: AgentRun;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  streamSession: AIStreamSession;
};

export type ThreadDetail = {
  thread: ChatThread;
  messages: ChatMessage[];
  runs: AgentRun[];
};

export type AIRunSnapshot = {
  run: AgentRun;
  assistantMessage: ChatMessage;
  steps: AgentStep[];
  toolCalls: ToolCallRecord[];
  events: RunEvent[];
  lastSeq: number;
};

export type LlmToolCall = {
  id: string;
  name: string;
  arguments: unknown;
};

export type ChatChunkPayload =
  | {
      kind: "stepUpdated";
      step: AgentStep;
    }
  | {
      kind: "providerSelected";
      snapshot: ProviderSnapshot;
    }
  | {
      kind: "providerSession";
      sessionId: string;
      resumed: boolean;
      workspaceRoot: string;
      threadSessionBound: boolean;
      bindingMode: string;
    }
  | {
      kind: "providerEvent";
      category: string;
      title: string;
      detail: string;
      data: unknown;
    }
  | {
      kind: "pageSwitched";
      event: {
        fromPageId: string;
        fromPagePath: string;
        toPageId: string;
        toPagePath: string;
      };
    }
  | {
      kind: "actionRequest";
      request: PageActionRequest;
    }
  | {
      kind: "actionStatus";
      actionId: string;
      status: string;
      output: unknown;
      error: string;
    }
  | {
      kind: "textDelta";
      delta: string;
    }
  | {
      kind: "toolCall";
      call: LlmToolCall;
    }
  | {
      kind: "toolResult";
      callId: string;
      toolName: string;
      output: unknown;
      isError: boolean;
    };

export type AIStreamChunkMessage = {
  type: "chunk";
  slotId: "ai-run-stream";
  sessionId: string;
  generation: number;
  runId: string;
  seq: number;
  payload: ChatChunkPayload;
};

export type AIStreamDoneMessage = {
  type: "done";
  slotId: "ai-run-stream";
  sessionId: string;
  generation: number;
  runId: string;
};

export type AIStreamErrorMessage = {
  type: "error";
  slotId: "ai-run-stream";
  sessionId: string;
  generation: number;
  runId: string;
  message: string;
};

export type AIStreamCancelMessage = {
  type: "cancel";
  slotId: "ai-run-stream";
  sessionId: string;
  generation: number;
  runId: string;
};

export type AIRunStreamMessage =
  | AIStreamChunkMessage
  | AIStreamDoneMessage
  | AIStreamErrorMessage
  | AIStreamCancelMessage;

export function listAIProviderProfiles() {
  return tauriInvoke<ProviderProfile[]>("ai_provider_list");
}

export function upsertAIProviderProfile(profile: ProviderProfileInput) {
  return tauriInvoke<ProviderProfile>("ai_provider_upsert", { profile });
}

export function deleteAIProviderProfile(profileId: string) {
  return tauriInvoke<void>("ai_provider_delete", { profileId });
}

export function getAICodexConfig() {
  return tauriInvoke<CodexConfig>("ai_codex_config_get");
}

export function saveAICodexConfig(input: CodexConfigInput) {
  return tauriInvoke<CodexConfig>("ai_codex_config_save", { input });
}

export function patchAICodexConfigToml(input: CodexConfigTomlPatchInput) {
  return tauriInvoke<string>("ai_codex_config_patch_toml", { input });
}

export function listAIVectorStoreProfiles() {
  return tauriInvoke<VectorStoreProfile[]>("ai_vector_store_list");
}

export function upsertAIVectorStoreProfile(profile: VectorStoreProfileInput) {
  return tauriInvoke<VectorStoreProfile>("ai_vector_store_upsert", { profile });
}

export function deleteAIVectorStoreProfile(profileId: string) {
  return tauriInvoke<void>("ai_vector_store_delete", { profileId });
}

export function listAIKnowledgeSources() {
  return tauriInvoke<KnowledgeSource[]>("ai_source_list");
}

export function upsertAIKnowledgeSource(source: KnowledgeSourceInput) {
  return tauriInvoke<KnowledgeSource>("ai_source_upsert", { source });
}

export function deleteAIKnowledgeSource(sourceId: string) {
  return tauriInvoke<void>("ai_source_delete", { sourceId });
}

export function syncAIKnowledgeSource(sourceId: string) {
  return tauriInvoke<IngestionJob>("ai_source_sync", { sourceId });
}

export function listAIThreads() {
  return tauriInvoke<ChatThread[]>("ai_thread_list");
}

export function getAIThreadDetail(threadId: string) {
  return tauriInvoke<ThreadDetail | null>("ai_thread_detail", { threadId });
}

export function startAIStream(request: AIStreamStartRequest) {
  return tauriInvoke<AIStreamStartResult>("ai_stream_start", { request });
}

export function cancelAIStream(runId: string) {
  return tauriInvoke<void>("ai_stream_cancel", { runId });
}

export function getAIStreamDetail(runId: string) {
  return tauriInvoke<AIRunSnapshot | null>("ai_stream_detail", { runId });
}

export function submitAIActionResult(result: PageActionResult) {
  return tauriInvoke<void>("ai_action_submit", { result });
}
