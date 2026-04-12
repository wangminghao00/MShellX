"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import {
  buildPageContextSnapshot,
  registerAiNavigationDispatcher,
} from "@hooks/ai/page-context-adapter";
import {
  cancelAIStream,
  getAIThreadDetail,
  listAIThreads,
  startAIStream,
  type ChatTaskHint,
  type AgentRun,
  type ChatMessage,
  type ProviderProfile,
} from "@services/api/ai";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { logDebug, logInfo } from "@services/client/app-log";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import {
  createClientMessage,
  sortChatMessages,
  sortRuns,
  toUiMessage,
  upsertMessage,
  upsertRun,
} from "./ai-message-adapter";
import type { AIAssistantSendOptions } from "./ai-assistant-chat-panel";
import { AIAssistantWindow } from "./ai-assistant-window";
import { resolveProviderReasoning, useAIAssistantRuntime } from "./use-ai-assistant-runtime";
import { type RunActivityState, useAIRunStream } from "./use-ai-run-stream";

function logAIAssistantPanel(message: string, details?: Record<string, unknown>) {
  logDebug("ai-assistant-panel", message, details);
}

function logAIAssistantPanelInfo(message: string, details?: Record<string, unknown>) {
  logInfo("ai-assistant-panel", message, details);
}

function resolveProviderForRequest(params: {
  providers: ProviderProfile[];
  codexModelOptions: string[];
  taskHint?: ChatTaskHint;
  model?: string;
}) {
  const { providers, codexModelOptions, taskHint, model } = params;
  const codexProvider = providers.find((provider) => provider.kind === "codex") ?? null;
  const normalizedModel = model?.trim() ?? "";
  if (taskHint === "code" && codexProvider) {
    return codexProvider;
  }
  if (codexProvider && normalizedModel && codexModelOptions.includes(normalizedModel)) {
    return codexProvider;
  }
  return providers[0] ?? null;
}

export function GlobalAIAssistantPanel() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const windowState = useAIAssistantStore((state) => state.window);
  const windowPosition = useAIAssistantStore((state) => state.windowPosition);
  const currentThreadId = useAIAssistantStore((state) => state.currentThreadId);
  const freshThreadRequested = useAIAssistantStore((state) => state.freshThreadRequested);
  const setContext = useAIAssistantStore((state) => state.setContext);
  const setCurrentThreadId = useAIAssistantStore((state) => state.setCurrentThreadId);
  const setFreshThreadRequested = useAIAssistantStore((state) => state.setFreshThreadRequested);
  const setWindowMinimized = useAIAssistantStore((state) => state.setWindowMinimized);
  const setWindowSize = useAIAssistantStore((state) => state.setWindowSize);
  const setWindowPosition = useAIAssistantStore((state) => state.setWindowPosition);
  const terminals = useWorkspaceStore((state) => state.terminals);
  const activeTerminalId = useWorkspaceStore((state) => state.activeTerminalId);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [, setRunActivities] = useState<Record<string, RunActivityState>>({});
  const [loading, setLoading] = useState(false);
  const sendingRef = useRef(false);

  const activeWorkspaceSessionId = useMemo(() => {
    if (activeTerminalId === null) {
      return null;
    }
    const active = terminals.find((item) => item.id === activeTerminalId);
    return hasWorkspaceProtocolCapability(active?.protocol, "monitor")
      ? getWorkspaceTerminalSessionId(active)
      : null;
  }, [activeTerminalId, terminals]);

  const runningRun = useMemo(
    () => runs.find((run) => run.status === "pending" || run.status === "running") ?? null,
    [runs],
  );
  const activeRunId = useMemo(
    () => runningRun?.id ?? runs[0]?.id ?? null,
    [runningRun, runs],
  );
  const activeRunStatus = useMemo(
    () => runs.find((run) => run.id === activeRunId)?.status ?? null,
    [activeRunId, runs],
  );

  const {
    runtimeLoading,
    codexModelOptions,
    providers,
  } = useAIAssistantRuntime(windowState.open);
  const [modelValue, setModelValue] = useState("");
  const [reasoningValue, setReasoningValue] = useState("");
  const activeProvider = providers[0] ?? null;

  const { clearRunTracking, connectRunStream, resetRunTracking } = useAIRunStream({
    open: windowState.open,
    activeRunId,
    setMessages,
    setRuns,
    setRunActivities,
    t,
  });

  const modelOptions = useMemo(() => {
    if (activeProvider?.kind === "codex") {
      return codexModelOptions;
    }
    const fallback = activeProvider?.defaultModel.trim() ?? "";
    return fallback ? [fallback] : [];
  }, [activeProvider, codexModelOptions]);
  const reasoningEnabled = activeProvider?.kind === "codex";

  const providerModelPlaceholder =
    activeProvider?.defaultModel.trim() || t("aiAssistant.runtimeModel");

  useEffect(() => {
    if (modelOptions.length === 0) {
      if (modelValue.trim()) {
        setModelValue("");
      }
      return;
    }
    const current = modelValue.trim();
    if (current && modelOptions.includes(current)) {
      return;
    }
    setModelValue(modelOptions[0]);
  }, [modelOptions, modelValue]);

  useEffect(() => {
    setReasoningValue(resolveProviderReasoning(activeProvider) ?? "");
  }, [activeProvider?.id]);

  useEffect(() => {
    const title = typeof document !== "undefined" ? document.title : "MShellX";
    setContext({
      pagePath: pathname || "/",
      pageTitle: title,
      workspaceSessionId: activeWorkspaceSessionId,
    });
  }, [activeWorkspaceSessionId, pathname, setContext]);

  useEffect(() => {
    return registerAiNavigationDispatcher((path) => {
      router.push(path);
    });
  }, [router]);

  useEffect(() => {
    let disposed = false;

    async function hydrate() {
      if (!windowState.open) {
        return;
      }

      logAIAssistantPanel("hydrate start", {
        currentThreadId,
        freshThreadRequested,
      });
      setLoading(true);

      try {
        if (currentThreadId) {
          const detail = ensureApiSuccess(await getAIThreadDetail(currentThreadId));
          if (disposed) {
            return;
          }
          if (detail) {
            logAIAssistantPanel("hydrate thread detail loaded", {
              threadId: detail.thread.id,
              messages: detail.messages.length,
              runs: detail.runs.length,
            });
            setFreshThreadRequested(false);
            setMessages(sortChatMessages(detail.messages));
            setRuns(sortRuns(detail.runs));
          } else {
            logAIAssistantPanel("hydrate thread missing", {
              currentThreadId,
            });
            setFreshThreadRequested(true);
            setCurrentThreadId(null);
            setMessages([]);
            setRuns([]);
            setRunActivities({});
          }
          return;
        }

        if (freshThreadRequested) {
          if (!disposed) {
            setMessages([]);
            setRuns([]);
            setRunActivities({});
          }
          return;
        }

        const threads = ensureApiArray(await listAIThreads());
        if (!disposed && threads[0]) {
          logAIAssistantPanel("hydrate thread list loaded", {
            count: threads.length,
            firstThreadId: threads[0].id,
          });
          setFreshThreadRequested(false);
          setCurrentThreadId(threads[0].id);
        } else if (!disposed) {
          setMessages([]);
          setRuns([]);
          setRunActivities({});
        }
      } catch (error) {
        logAIAssistantPanelInfo("hydrate failed", {
          currentThreadId,
          freshThreadRequested,
          error: error instanceof Error ? error.message : String(error),
        });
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
  }, [
    currentThreadId,
    freshThreadRequested,
    setCurrentThreadId,
    setFreshThreadRequested,
    windowState.open,
  ]);

  const onSend = useCallback(
    async (value: string, options?: AIAssistantSendOptions) => {
      if (sendingRef.current) {
        logAIAssistantPanel("send ignored while another send is pending");
        return;
      }
      try {
        sendingRef.current = true;
        const requestedTaskHint = options?.taskHint;
        const requestedModel = options?.model?.trim() || modelValue.trim();
        const requestedReasoning =
          reasoningEnabled && options?.reasoningEffort?.trim()
            ? options.reasoningEffort.trim()
            : "";
        const providerForRequest = resolveProviderForRequest({
          providers,
          codexModelOptions,
          taskHint: requestedTaskHint,
          model: requestedModel,
        });
        const requestedProviderId = options?.providerId?.trim() || providerForRequest?.id || null;
        const requestedProviderMode = options?.providerId?.trim() ? "explicit" : "auto";

        logAIAssistantPanel("send requested", {
          currentThreadId,
          freshThreadRequested,
          activeProviderId: activeProvider?.id ?? null,
          requestProviderId: requestedProviderId,
          requestProviderMode: requestedProviderMode,
          requestProviderKind: providerForRequest?.kind ?? null,
          pathname,
          messageLength: value.length,
          model: requestedModel,
          reasoningEffort: requestedReasoning,
        });
        const pageTitle = typeof document !== "undefined" ? document.title : "MShellX";
        const pageContext = await buildPageContextSnapshot(
          pathname || "/",
          pageTitle,
          activeWorkspaceSessionId,
        );
        const result = ensureApiValue(
          await startAIStream({
            threadId: currentThreadId,
            createNewThread: freshThreadRequested || !currentThreadId,
            message: value,
            pageContext,
            providerId: requestedProviderId,
            providerMode: requestedProviderMode,
            model: requestedModel || null,
            reasoningEffort: requestedReasoning || null,
            taskHint: options?.taskHint,
          }),
        );

        await connectRunStream(result.run.id);

        logAIAssistantPanel("send accepted", {
          runId: result.run.id,
          threadId: result.thread.id,
          resumedThread: currentThreadId === result.thread.id,
          activeProviderId: activeProvider?.id ?? null,
          requestProviderId: requestedProviderId,
          requestProviderMode: requestedProviderMode,
          requestProviderKind: providerForRequest?.kind ?? null,
          streamSessionId: result.streamSession.sessionId,
        });
        resetRunTracking(result.run.id);
        setFreshThreadRequested(false);
        setCurrentThreadId(result.thread.id);
        setMessages((items) =>
          currentThreadId === result.thread.id
            ? upsertMessage(upsertMessage(items, result.userMessage), result.assistantMessage)
            : sortChatMessages([result.userMessage, result.assistantMessage]),
        );
        setRuns((items) =>
          currentThreadId === result.thread.id ? upsertRun(items, result.run) : [result.run],
        );
      } catch (error) {
        logAIAssistantPanelInfo("send failed", {
          currentThreadId,
          freshThreadRequested,
          activeProviderId: activeProvider?.id ?? null,
          providers: providers.map((provider) => ({ id: provider.id, kind: provider.kind })),
          error: error instanceof Error ? error.message : String(error),
        });
        const message =
          error instanceof Error ? error.message : String(error);
        setMessages((items) =>
          upsertMessage(items, createClientMessage("system", message, "error")),
        );
      } finally {
        sendingRef.current = false;
      }
    },
    [
      activeWorkspaceSessionId,
      providers,
      connectRunStream,
      codexModelOptions,
      modelValue,
      currentThreadId,
      freshThreadRequested,
      pathname,
      resetRunTracking,
      reasoningEnabled,
      activeProvider,
      setCurrentThreadId,
      setFreshThreadRequested,
      t,
    ],
  );

  if (!windowState.open || windowState.minimized) {
    return null;
  }

  const sortedUiMessages = sortChatMessages(messages).map((message) => toUiMessage(message));

  return (
    <AIAssistantWindow
      windowState={windowState}
      windowPosition={windowPosition}
      messages={sortedUiMessages}
      activeRunStatus={activeRunStatus}
      busy={loading || runtimeLoading || runningRun !== null}
      onMinimize={() => setWindowMinimized(true)}
      onResize={(delta) => setWindowSize(windowState.width + delta, windowState.height + delta)}
      onWindowPositionChange={setWindowPosition}
      onSend={(value, options) => {
        void onSend(value, options);
      }}
      onStop={() => {
        if (!runningRun) {
          return;
        }
        logAIAssistantPanel("stop requested", {
          runId: runningRun.id,
        });
        void cancelAIStream(runningRun.id);
      }}
      onClear={() => {
        logAIAssistantPanel("clear requested", {
          currentThreadId,
          activeRunId,
        });
        setFreshThreadRequested(true);
        clearRunTracking();
        void connectRunStream(null);
        setCurrentThreadId(null);
        setMessages([]);
        setRuns([]);
        setRunActivities({});
      }}
      modelValue={modelValue}
      modelOptions={modelOptions}
      reasoningValue={reasoningValue}
      reasoningEnabled={reasoningEnabled}
      modelPlaceholder={providerModelPlaceholder}
      onModelChange={setModelValue}
      onReasoningChange={setReasoningValue}
    />
  );
}
