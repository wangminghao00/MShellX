"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { buildPageContextSnapshot } from "@hooks/ai/page-context-adapter";
import {
  cancelAIStream,
  getAICodexConfig,
  getAIThreadDetail,
  listAIProviderProfiles,
  listAIThreads,
  patchAICodexRuntime,
  retryAIStream,
  startAIStream,
  type AiRunEvent,
  type AiRunSnapshot,
  type AgentRun,
  type AgentStep,
  type ChatMessage,
  type CodexConfig,
  type ProviderProfile,
  type ToolCallRecord,
} from "@services/api/ai";
import { appWebSocketClient, type AIRunStreamSocketMessage } from "@services/client/app-websocket-client";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { useAIAssistantStore, type AIAssistantMessage } from "@stores/assistant/use-ai-assistant-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import { AIAssistantWindow } from "./ai-assistant-window";

const DEFAULT_REASONING_EFFORT = "medium";
const DEFAULT_CODEX_MODELS = ["gpt-5.4", "gpt-5.3", "gpt-5.2", "gpt-5.1"];

function translateKnownAIMessage(
  text: string,
  t: ReturnType<typeof useI18n>["t"],
): string | null {
  if (text === "No enabled AI chat provider is configured") {
    return t("aiAssistant.errorNoChatProvider");
  }

  if (text === "No enabled AI embedding provider is configured") {
    return t("aiAssistant.errorNoEmbeddingProvider");
  }

  if (text === "Apply Changes needs a concrete local action") {
    return t("aiAssistant.errorApplyChangesTarget");
  }

  if (text.startsWith("All AI chat providers failed:")) {
    const detail = text.slice("All AI chat providers failed:".length).trim();
    const localizedDetail =
      translateKnownAIMessage(detail, t) ?? (detail || t("aiAssistant.statusUnknown"));
    return t("aiAssistant.errorAllChatProvidersFailed", {
      message: localizedDetail,
    });
  }

  if (text.startsWith("Unknown AI provider profile:")) {
    return t("aiAssistant.errorProviderProfileMissing");
  }

  const disabledProviderMatch = text.match(/^AI provider `(.+?)` is disabled$/);
  if (disabledProviderMatch) {
    return t("aiAssistant.errorProviderDisabled", {
      name: disabledProviderMatch[1],
    });
  }

  if (
    text.includes("Codex CLI was not found in PATH")
    || text.includes("Install Codex or set CODEX_CLI_PATH")
  ) {
    return t("aiAssistant.errorCodexCliMissing");
  }

  if (text.startsWith("Codex CLI request timed out")) {
    return t("aiAssistant.errorCodexCliTimedOut");
  }

  if (text === "No enabled Codex provider is configured") {
    return t("aiAssistant.errorNoChatProvider");
  }

  if (text === "AI assistant v2 currently supports the Codex provider only") {
    return t("aiAssistant.runtimeCodexOnly", {
      name: "Codex",
    });
  }

  if (text.includes("Codex provider") && text.includes("local Codex CLI runtime")) {
    return t("aiAssistant.errorCodexCliRouting");
  }

  if (text.includes("Codex CLI")) {
    return t("aiAssistant.errorCodexCliUnavailable", {
      message: text,
    });
  }

  return null;
}

function localizeAIMessageText(text: string, t: ReturnType<typeof useI18n>["t"]) {
  const normalized = text.trim();
  return translateKnownAIMessage(normalized, t) ?? text;
}

function toUiMessage(
  message: ChatMessage,
  t: ReturnType<typeof useI18n>["t"],
): AIAssistantMessage {
  return {
    id: message.id,
    role: message.role,
    content: localizeAIMessageText(message.content, t),
    createdAt: message.createdAt,
    status:
      message.status === "running" || message.status === "error" || message.status === "done"
        ? message.status
        : "done",
  };
}

function upsertMessage(list: ChatMessage[], message: ChatMessage) {
  const index = list.findIndex((item) => item.id === message.id);
  if (index === -1) {
    return [...list, message].sort((left, right) => left.createdAt - right.createdAt);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? message : item));
}

function upsertRun(list: AgentRun[], run: AgentRun) {
  const index = list.findIndex((item) => item.id === run.id);
  if (index === -1) {
    return [run, ...list].sort((left, right) => right.createdAt - left.createdAt);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? run : item));
}

function upsertStep(list: AgentStep[], step: AgentStep) {
  const index = list.findIndex((item) => item.id === step.id);
  if (index === -1) {
    return [...list, step].sort((left, right) => left.stepOrder - right.stepOrder);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? step : item));
}

function upsertToolCall(list: ToolCallRecord[], toolCall: ToolCallRecord) {
  const index = list.findIndex((item) => item.id === toolCall.id);
  if (index === -1) {
    return [...list, toolCall].sort((left, right) => left.createdAt - right.createdAt);
  }
  return list.map((item, itemIndex) => (itemIndex === index ? toolCall : item));
}

function readObject<T>(value: unknown): T | null {
  return value && typeof value === "object" ? (value as T) : null;
}

function createClientMessage(role: ChatMessage["role"], content: string, status: string): ChatMessage {
  return {
    id:
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `ai-local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    threadId: "local",
    runId: null,
    role,
    content,
    status,
    context: {},
    createdAt: Date.now(),
  };
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function resolveRuntimeModel(provider: ProviderProfile | null, codexConfig: CodexConfig | null) {
  return (
    codexConfig?.model.trim()
    || provider?.defaultModel.trim()
    || DEFAULT_CODEX_MODELS[0]
  );
}

function resolveReasoningEffort(codexConfig: CodexConfig | null) {
  return codexConfig?.modelReasoningEffort.trim() || DEFAULT_REASONING_EFFORT;
}

function buildRuntimeModelOptions(
  provider: ProviderProfile | null,
  codexConfig: CodexConfig | null,
  runtimeModel: string,
) {
  const candidates = [
    runtimeModel,
    codexConfig?.model ?? "",
    provider?.defaultModel ?? "",
    ...readStringArray(provider?.config?.modelOptions),
    ...readStringArray(provider?.config?.models),
    ...DEFAULT_CODEX_MODELS,
  ];

  return candidates.filter((item, index, list) => item && list.indexOf(item) === index);
}

export function GlobalAIAssistantPanel() {
  const pathname = usePathname();
  const { t } = useI18n();
  const windowState = useAIAssistantStore((state) => state.window);
  const windowPosition = useAIAssistantStore((state) => state.windowPosition);
  const sessionContext = useAIAssistantStore((state) => state.context);
  const currentThreadId = useAIAssistantStore((state) => state.currentThreadId);
  const setContext = useAIAssistantStore((state) => state.setContext);
  const setCurrentThreadId = useAIAssistantStore((state) => state.setCurrentThreadId);
  const setWindowMinimized = useAIAssistantStore((state) => state.setWindowMinimized);
  const setWindowSize = useAIAssistantStore((state) => state.setWindowSize);
  const setWindowPosition = useAIAssistantStore((state) => state.setWindowPosition);
  const terminals = useWorkspaceStore((state) => state.terminals);
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [codexConfig, setCodexConfig] = useState<CodexConfig | null>(null);
  const [runtimeModel, setRuntimeModel] = useState("");
  const [runtimeReasoningEffort, setRuntimeReasoningEffort] = useState(DEFAULT_REASONING_EFFORT);
  const currentThreadIdRef = useRef<string | null>(currentThreadId);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const runSeqRef = useRef<Map<string, number>>(new Map());
  const runStepsRef = useRef<Map<string, AgentStep[]>>(new Map());
  const runToolCallsRef = useRef<Map<string, ToolCallRecord[]>>(new Map());
  const runEventsRef = useRef<Map<string, AiRunEvent[]>>(new Map());
  const activeStreamRunIdRef = useRef<string | null>(null);
  const freshThreadModeRef = useRef(false);
  const runtimeDraftDirtyRef = useRef(false);
  const runtimeSeedRef = useRef("");

  const activeWorkspaceSessionId = useMemo(() => {
    if (activeTerminalId === null) return null;
    const active = terminals.find((item) => item.id === activeTerminalId);
    return hasWorkspaceProtocolCapability(active?.protocol, "monitor")
      ? getWorkspaceTerminalSessionId(active)
      : null;
  }, [activeTerminalId, terminals]);

  const runningRun = useMemo(
    () => runs.find((item) => item.status === "pending" || item.status === "running") ?? null,
    [runs]
  );
  const enabledProvider = useMemo(
    () => providers.find((item) => item.enabled) ?? null,
    [providers],
  );
  const activeRunId = useMemo(() => runningRun?.id ?? runs[0]?.id ?? null, [runningRun, runs]);
  const activeRunStatus = useMemo(
    () => runs.find((item) => item.id === activeRunId)?.status ?? null,
    [activeRunId, runs]
  );
  const runtimeProviderName = useMemo(() => {
    if (!enabledProvider) {
      return null;
    }
    if (enabledProvider.kind === "codex") {
      return codexConfig?.providerName.trim() || enabledProvider.name;
    }
    return enabledProvider.name;
  }, [codexConfig, enabledProvider]);
  const runtimeModelOptions = useMemo(
    () => buildRuntimeModelOptions(enabledProvider, codexConfig, runtimeModel),
    [codexConfig, enabledProvider, runtimeModel],
  );
  const runtimeLockedReason = useMemo(() => {
    if (!enabledProvider) {
      return t("aiAssistant.runtimeProviderMissing");
    }
    if (enabledProvider.kind !== "codex") {
      return t("aiAssistant.runtimeCodexOnly", {
        name: enabledProvider.name,
      });
    }
    if (runtimeLoading && !codexConfig) {
      return t("aiAssistant.runtimeLoading");
    }
    if (codexConfig?.loadError.trim()) {
      return t("aiAssistant.runtimeCodexConfigInvalid");
    }
    if (codexConfig && !codexConfig.cliAvailable) {
      return t("aiAssistant.runtimeCodexCliUnavailable", {
        message: codexConfig.cliError.trim() || t("aiAssistant.statusUnknown"),
      });
    }
    return null;
  }, [codexConfig, enabledProvider, runtimeLoading, t]);
  const sendBlockedReason = useMemo(() => {
    if (!enabledProvider) {
      return t("aiAssistant.errorNoChatProvider");
    }
    if (enabledProvider.kind !== "codex") {
      return t("aiAssistant.runtimeCodexOnly", {
        name: enabledProvider.name,
      });
    }
    if (codexConfig?.loadError.trim()) {
      return t("aiAssistant.runtimeCodexConfigInvalid");
    }
    if (codexConfig && !codexConfig.cliAvailable) {
      return t("aiAssistant.runtimeCodexCliUnavailable", {
        message: codexConfig.cliError.trim() || t("aiAssistant.statusUnknown"),
      });
    }
    return null;
  }, [codexConfig, enabledProvider, t]);

  useEffect(() => {
    currentThreadIdRef.current = currentThreadId;
  }, [currentThreadId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    const title = typeof document !== "undefined" ? document.title : "MShellX";
    setContext({
      pagePath: pathname || "/",
      pageTitle: title,
      workspaceSessionId: activeWorkspaceSessionId,
    });
  }, [activeWorkspaceSessionId, pathname, setContext]);

  useEffect(() => {
    let disposed = false;

    async function loadRuntimeState() {
      if (!windowState.open) {
        return;
      }

      setRuntimeLoading(true);
      try {
        const [providersResult, codexResult] = await Promise.allSettled([
          listAIProviderProfiles().then(ensureApiArray),
          getAICodexConfig().then(ensureApiValue),
        ]);

        if (disposed) {
          return;
        }

        const nextProviders =
          providersResult.status === "fulfilled" ? providersResult.value : [];
        const nextCodexConfig =
          codexResult.status === "fulfilled" ? codexResult.value : null;

        setProviders(nextProviders);
        setCodexConfig(nextCodexConfig);

        const nextEnabledProvider = nextProviders.find((item) => item.enabled) ?? null;
        const seedKey = [
          nextEnabledProvider?.id ?? "none",
          nextCodexConfig?.model ?? "",
          nextCodexConfig?.modelReasoningEffort ?? "",
        ].join("|");

        if (!runtimeDraftDirtyRef.current || runtimeSeedRef.current !== seedKey) {
          setRuntimeModel(resolveRuntimeModel(nextEnabledProvider, nextCodexConfig));
          setRuntimeReasoningEffort(resolveReasoningEffort(nextCodexConfig));
          runtimeDraftDirtyRef.current = false;
          runtimeSeedRef.current = seedKey;
        }
      } finally {
        if (!disposed) {
          setRuntimeLoading(false);
        }
      }
    }

    void loadRuntimeState();

    return () => {
      disposed = true;
    };
  }, [windowState.open]);

  useEffect(() => {
    if (!runtimeModel && runtimeModelOptions[0]) {
      setRuntimeModel(runtimeModelOptions[0]);
    }
  }, [runtimeModel, runtimeModelOptions]);

  useEffect(() => {
    if (!runtimeReasoningEffort.trim()) {
      setRuntimeReasoningEffort(DEFAULT_REASONING_EFFORT);
    }
  }, [runtimeReasoningEffort]);

  useEffect(() => {
    let disposed = false;
    async function hydrate() {
      if (!windowState.open) return;
      setLoading(true);
      try {
        if (currentThreadId) {
          const detail = ensureApiSuccess(await getAIThreadDetail(currentThreadId));
          if (!disposed) {
            if (detail) {
              freshThreadModeRef.current = false;
              currentThreadIdRef.current = detail.thread.id;
              runSeqRef.current.clear();
              runStepsRef.current.clear();
              runToolCallsRef.current.clear();
              runEventsRef.current.clear();
              messagesRef.current = detail.messages;
              setMessages(detail.messages);
              setRuns(detail.runs);
            } else {
              currentThreadIdRef.current = null;
              runSeqRef.current.clear();
              runStepsRef.current.clear();
              runToolCallsRef.current.clear();
              runEventsRef.current.clear();
              setCurrentThreadId(null);
              messagesRef.current = [];
              setMessages([]);
              setRuns([]);
            }
          }
          return;
        }
        if (freshThreadModeRef.current) {
          if (!disposed) {
            messagesRef.current = [];
            setMessages([]);
            setRuns([]);
          }
          return;
        }
        const threads = ensureApiArray(await listAIThreads());
        if (!disposed && threads[0]) {
          currentThreadIdRef.current = threads[0].id;
          setCurrentThreadId(threads[0].id);
        }
      } finally {
        if (!disposed) {
          setLoading(false);
        }
      }
    }
    void hydrate();
    return () => {
      disposed = true;
    };
  }, [currentThreadId, setCurrentThreadId, windowState.open]);

  const applyRunSnapshot = useCallback((snapshot: AiRunSnapshot) => {
    runSeqRef.current.set(snapshot.run.id, snapshot.lastSeq);
    runStepsRef.current.set(snapshot.run.id, snapshot.steps);
    runToolCallsRef.current.set(snapshot.run.id, snapshot.toolCalls);
    runEventsRef.current.set(snapshot.run.id, snapshot.bufferedEvents);

    setRuns((items) => upsertRun(items, snapshot.run));
    setMessages((items) => {
      const next = upsertMessage(items, snapshot.assistantMessage);
      messagesRef.current = next;
      return next;
    });
  }, []);

  const applyRunEvent = useCallback((event: AiRunEvent) => {
    const lastSeq = runSeqRef.current.get(event.runId) ?? 0;
    if (event.seq <= lastSeq) {
      return;
    }

    runSeqRef.current.set(event.runId, event.seq);
    const existingEvents = runEventsRef.current.get(event.runId) ?? [];
    runEventsRef.current.set(event.runId, [...existingEvents, event].slice(-200));

    const normalized = readObject<Record<string, unknown>>(event.normalized) ?? {};

    if (event.kind === "textDelta") {
      const delta = typeof normalized.delta === "string" ? normalized.delta : "";
      if (!delta) {
        return;
      }
      setMessages((items) => {
        const next = items.map((item) =>
          item.runId === event.runId && item.role === "assistant"
            ? { ...item, content: `${item.content}${delta}`, status: "running" }
            : item
        );
        messagesRef.current = next;
        return next;
      });
      return;
    }

    if (event.kind === "messageUpdated") {
      const message = readObject<ChatMessage>(normalized.message);
      if (message) {
        setMessages((items) => {
          const next = upsertMessage(items, message);
          messagesRef.current = next;
          return next;
        });
      }
      return;
    }

    if (event.kind === "runUpdated") {
      const run = readObject<AgentRun>(normalized.run);
      if (run) {
        setRuns((items) => upsertRun(items, run));
      }
      return;
    }

    if (event.kind === "stepUpdated") {
      const step = readObject<AgentStep>(normalized.step);
      if (step) {
        runStepsRef.current.set(
          event.runId,
          upsertStep(runStepsRef.current.get(event.runId) ?? [], step),
        );
      }
      return;
    }

    if (event.kind === "toolCallUpdated") {
      const toolCall = readObject<ToolCallRecord>(normalized.toolCall);
      if (toolCall) {
        runToolCallsRef.current.set(
          event.runId,
          upsertToolCall(runToolCallsRef.current.get(event.runId) ?? [], toolCall),
        );
      }
    }
  }, []);

  const connectRunStream = useCallback(async (runId: string | null) => {
    activeStreamRunIdRef.current = runId;
    try {
      const generation = await appWebSocketClient.setAIRunStream(runId);
      if (generation > 0) {
        await appWebSocketClient.waitForSlotReady("ai-run-stream", generation);
      }
    } catch (error) {
      console.warn("[ai-run-stream] subscribe failed", {
        runId,
        error,
      });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = appWebSocketClient.subscribeAIRunStream(
      (event: AIRunStreamSocketMessage) => {
        if (
          activeStreamRunIdRef.current &&
          event.sessionId !== activeStreamRunIdRef.current
        ) {
          return;
        }

        if (event.type === "aiRunSnapshot") {
          applyRunSnapshot(event.snapshot);
          return;
        }

        applyRunEvent(event.event);
      }
    );
    return unsubscribe;
  }, [applyRunEvent, applyRunSnapshot]);

  useEffect(() => {
    if (!windowState.open) {
      void connectRunStream(null);
      return;
    }
    const targetRunId =
      runs.find((item) => item.status === "pending" || item.status === "running")?.id ?? null;
    void connectRunStream(targetRunId);
  }, [connectRunStream, runs, windowState.open]);

  const onSend = useCallback(
    async (value: string) => {
      try {
        if (sendBlockedReason) {
          throw new Error(sendBlockedReason);
        }

        freshThreadModeRef.current = false;
        const pageTitle = typeof document !== "undefined" ? document.title : "MShellX";
        const pageContext = await buildPageContextSnapshot(
          pathname || "/",
          pageTitle,
          activeWorkspaceSessionId
        );
        const chatOptions = enabledProvider
          ? {
              providerId: enabledProvider.id,
              model:
                enabledProvider.kind === "codex"
                  ? runtimeModel.trim() || resolveRuntimeModel(enabledProvider, codexConfig)
                  : enabledProvider.defaultModel.trim(),
              reasoningEffort:
                enabledProvider.kind === "codex"
                  ? runtimeReasoningEffort.trim() || resolveReasoningEffort(codexConfig)
                  : "",
            }
          : undefined;

        if (enabledProvider?.kind === "codex" && chatOptions) {
          const nextCodexConfig = ensureApiValue(
            await patchAICodexRuntime({
              model: chatOptions.model,
              modelReasoningEffort: chatOptions.reasoningEffort,
            }),
          );
          setCodexConfig(nextCodexConfig);
          setRuntimeModel(resolveRuntimeModel(enabledProvider, nextCodexConfig));
          setRuntimeReasoningEffort(resolveReasoningEffort(nextCodexConfig));
          runtimeDraftDirtyRef.current = false;
          runtimeSeedRef.current = [
            enabledProvider.id,
            nextCodexConfig.model,
            nextCodexConfig.modelReasoningEffort,
          ].join("|");
        }

        const result = ensureApiValue(
          await startAIStream({
            threadId: currentThreadId,
            message: value,
            pageContext,
            chatOptions,
          })
        );

        currentThreadIdRef.current = result.thread.id;
        runSeqRef.current.delete(result.run.id);
        runStepsRef.current.delete(result.run.id);
        runToolCallsRef.current.delete(result.run.id);
        runEventsRef.current.delete(result.run.id);
        setCurrentThreadId(result.thread.id);
        setMessages((items) => {
          const next =
            currentThreadId === result.thread.id
              ? upsertMessage(upsertMessage(items, result.userMessage), result.assistantMessage)
              : [result.userMessage, result.assistantMessage];
          messagesRef.current = next;
          return next;
        });
        setRuns((items) =>
          currentThreadId === result.thread.id ? upsertRun(items, result.run) : [result.run]
        );
        await connectRunStream(result.streamSession.runId);
      } catch (error) {
        const message =
          error instanceof Error
            ? localizeAIMessageText(error.message, t)
            : t("aiAssistant.requestFailed");
        setMessages((items) => {
          const next = upsertMessage(items, createClientMessage("system", message, "error"));
          messagesRef.current = next;
          return next;
        });
      }
    },
    [
      activeWorkspaceSessionId,
      codexConfig,
      connectRunStream,
      currentThreadId,
      enabledProvider,
      pathname,
      runtimeModel,
      runtimeReasoningEffort,
      sendBlockedReason,
      setCurrentThreadId,
      t,
    ]
  );

  const onRetry = useCallback(async () => {
    if (!activeRunId) return;
    try {
      freshThreadModeRef.current = false;
      const result = ensureApiValue(await retryAIStream({ runId: activeRunId }));
      currentThreadIdRef.current = result.thread.id;
      runSeqRef.current.delete(result.run.id);
      runStepsRef.current.delete(result.run.id);
      runToolCallsRef.current.delete(result.run.id);
      runEventsRef.current.delete(result.run.id);
      setCurrentThreadId(result.thread.id);
      setMessages((items) => {
        const next =
          currentThreadId === result.thread.id
            ? upsertMessage(upsertMessage(items, result.userMessage), result.assistantMessage)
            : [result.userMessage, result.assistantMessage];
        messagesRef.current = next;
        return next;
      });
      setRuns((items) =>
        currentThreadId === result.thread.id ? upsertRun(items, result.run) : [result.run]
      );
      await connectRunStream(result.streamSession.runId);
    } catch (error) {
      const message =
        error instanceof Error
          ? localizeAIMessageText(error.message, t)
          : t("aiAssistant.retryFailed");
      setMessages((items) => {
        const next = upsertMessage(items, createClientMessage("system", message, "error"));
        messagesRef.current = next;
        return next;
      });
    }
  }, [activeRunId, connectRunStream, currentThreadId, setCurrentThreadId, t]);

  if (!windowState.open || windowState.minimized) {
    return null;
  }

  return (
    <AIAssistantWindow
      windowState={windowState}
      windowPosition={windowPosition}
      pageTitle={sessionContext.pageTitle}
      messages={messages.map((message) => toUiMessage(message, t))}
      activeRunId={activeRunId}
      activeRunStatus={activeRunStatus}
      busy={loading || runtimeLoading || runningRun !== null}
      runtimeProviderName={runtimeProviderName}
      runtimeModel={runtimeModel}
      runtimeReasoningEffort={runtimeReasoningEffort}
      runtimeModelOptions={runtimeModelOptions}
      runtimeLockedReason={runtimeLockedReason}
      pendingConfirmPreview={null}
      onConfirmPending={() => undefined}
      onCancelPending={() => undefined}
      onMinimize={() => setWindowMinimized(true)}
      onResize={(delta) => setWindowSize(windowState.width + delta, windowState.height + delta)}
      onWindowPositionChange={setWindowPosition}
      onSend={(value) => {
        void onSend(value);
      }}
      onStop={() => {
        if (!runningRun) return;
        void cancelAIStream(runningRun.id);
      }}
      onRetry={() => {
        void onRetry();
      }}
      onClear={() => {
        freshThreadModeRef.current = true;
        currentThreadIdRef.current = null;
        activeStreamRunIdRef.current = null;
        runSeqRef.current.clear();
        runStepsRef.current.clear();
        runToolCallsRef.current.clear();
        runEventsRef.current.clear();
        messagesRef.current = [];
        void connectRunStream(null);
        setCurrentThreadId(null);
        setMessages([]);
        setRuns([]);
      }}
      onRuntimeModelChange={(value) => {
        runtimeDraftDirtyRef.current = true;
        setRuntimeModel(value);
      }}
      onRuntimeReasoningChange={(value) => {
        runtimeDraftDirtyRef.current = true;
        setRuntimeReasoningEffort(value);
      }}
    />
  );
}
