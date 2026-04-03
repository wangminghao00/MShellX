import { tauriInvoke } from "@services/client/tauri-client";

export type ProviderKind = "codex" | "openAi" | "claude" | "ollama";
export type VectorStoreKind = "qdrant" | "weaviate";
export type KnowledgeSourceKind =
  | "localPath"
  | "remotePath"
  | "scripts"
  | "tasks"
  | "connections";
export type ProviderHealthStatus =
  | "unknown"
  | "healthy"
  | "degraded"
  | "unhealthy"
  | "circuitOpen";
export type KnowledgeJobStatus =
  | "pending"
  | "running"
  | "indexed"
  | "degraded"
  | "failed"
  | "canceled";
export type AgentRunStatus = "pending" | "running" | "succeeded" | "failed" | "canceled";
export type AgentStepStatus = AgentRunStatus;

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
  model: string;
  modelReasoningEffort: string;
  modelProvider: string;
  baseUrl: string;
  wireApi: string;
  cliPath: string;
  cliVersion: string;
  cliAvailable: boolean;
  cliError: string;
  hasOpenaiApiKey: boolean;
  hasAnthropicApiKey: boolean;
  loadError: string;
};

export type CodexConfigInput = {
  providerName: string;
  configToml: string;
  authJson: string;
};

export type CodexRuntimePatch = {
  model: string;
  modelReasoningEffort: string;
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

export type ProviderHealth = {
  profileId: string;
  status: ProviderHealthStatus;
  lastError: string;
  consecutiveFailures: number;
  circuitOpenUntil?: number | null;
  updatedAt: number;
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

export type KnowledgeSearchHit = {
  sourceId: string;
  documentId: string;
  chunkId: string;
  title: string;
  snippet: string;
  score: number;
  citation: Record<string, unknown>;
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
  role: "system" | "user" | "assistant" | string;
  content: string;
  status: string;
  context: Record<string, unknown>;
  createdAt: number;
};

export type AgentRun = {
  id: string;
  threadId: string;
  status: AgentRunStatus;
  question: string;
  answer: string;
  error: string;
  pageContext: Record<string, unknown>;
  chatOptions: ChatOptions;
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
  input: Record<string, unknown>;
  output: Record<string, unknown>;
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
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
};

export type PageContextSnapshot = {
  pageId: string;
  pagePath: string;
  pageTitle: string;
  summary: string;
  activeSessionId?: string | null;
  selectedEntity?: Record<string, unknown>;
  data?: Record<string, unknown>;
};

export type AIStreamStartRequest = {
  threadId?: string | null;
  message: string;
  pageContext: PageContextSnapshot;
  chatOptions?: ChatOptions;
};

export type ChatOptions = {
  providerId?: string | null;
  model?: string;
  reasoningEffort?: string;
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

export type RunDetail = {
  run: AgentRun;
  steps: AgentStep[];
  toolCalls: ToolCallRecord[];
};

export type AiRunEvent = {
  runId: string;
  seq: number;
  ts: number;
  source: string;
  kind: string;
  raw: Record<string, unknown>;
  normalized: Record<string, unknown>;
};

export type AiRunSnapshot = {
  run: AgentRun;
  assistantMessage: ChatMessage;
  steps: AgentStep[];
  toolCalls: ToolCallRecord[];
  lastSeq: number;
  bufferedEvents: AiRunEvent[];
};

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

export function patchAICodexRuntime(input: CodexRuntimePatch) {
  return tauriInvoke<CodexConfig>("ai_codex_runtime_patch", { input });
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

export function searchAIKnowledge(query: string, limit = 8) {
  return tauriInvoke<KnowledgeSearchHit[]>("ai_knowledge_search", { query, limit });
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

export function retryAIStream(request: { runId: string }) {
  return tauriInvoke<AIStreamStartResult>("ai_stream_retry", { request });
}

export function cancelAIStream(runId: string) {
  return tauriInvoke<void>("ai_stream_cancel", { runId });
}

export function getAIStreamDetail(runId: string) {
  return tauriInvoke<AiRunSnapshot | null>("ai_stream_detail", { runId });
}
