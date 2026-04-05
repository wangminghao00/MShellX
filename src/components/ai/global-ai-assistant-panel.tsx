"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@hooks/app/use-i18n";
import { buildPageContextSnapshot } from "@hooks/ai/page-context-adapter";
import {
  cancelAIStream,
  getAIThreadDetail,
  listAIThreads,
  startAIStream,
  type ChatTaskHint,
  type AgentRun,
  type ChatMessage,
} from "@services/api/ai";
import { ensureApiArray, ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import { logInfo } from "@services/client/app-log";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";
import { useWorkspaceStore } from "@stores/workspace/use-workspace-store";
import { hasWorkspaceProtocolCapability } from "@models/workspace/workspace-protocols";
import { getWorkspaceTerminalSessionId } from "@models/workspace/workspace-session";
import {
  createClientMessage,
  localizeAIMessageText,
  toUiMessage,
  upsertMessage,
  upsertRun,
} from "./ai-message-adapter";
import { AIAssistantWindow } from "./ai-assistant-window";
import { resolveProviderReasoning, useAIAssistantRuntime } from "./use-ai-assistant-runtime";
import { type RunActivityState, useAIRunStream } from "./use-ai-run-stream";

function logAIAssistantPanel(message: string, details?: Record<string, unknown>) {
  logInfo("ai-assistant-panel", message, details);
}

export function GlobalAIAssistantPanel() {
  const pathname = usePathname();
  const { t } = useI18n();
  const windowState = useAIAssistantStore((state) => state.window);
  const windowPosition = useAIAssistantStore((state) => state.windowPosition);
  const sessionContext = useAIAssistantStore((state) => state.context);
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
  const [runActivities, setRunActivities] = useState<Record<string, RunActivityState>>({});
  const [loading, setLoading] = useState(false);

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
    providerDisabledReason,
    runtimeLoading,
    activeProvider,
    sendBlockedReason,
    codexModelOptions,
    providers,
  } = useAIAssistantRuntime(windowState.open, t);
  const [modelValue, setModelValue] = useState("");
  const [reasoningValue, setReasoningValue] = useState("");

  const { clearRunTracking, connectRunStream, resetRunTracking } = useAIRunStream({
    open: windowState.open,
    activeRunId,
    setMessages,
    setRuns,
    setRunActivities,
    t,
  });

  const activeRunActivity = useMemo(
    () => (activeRunId ? runActivities[activeRunId] ?? null : null),
    [activeRunId, runActivities],
  );
  const activeRunEvents = useMemo(
    () => activeRunActivity?.events ?? [],
    [activeRunActivity],
  );

  const codexEnabled = useMemo(
    () => providers.some((provider) => provider.kind === "codex"),
    [providers],
  );
  const shouldUseCodexModelList = useMemo(
    () => activeProvider?.kind === "codex" || (!activeProvider && codexEnabled),
    [activeProvider, codexEnabled],
  );
  const modelOptions = useMemo(() => {
    if (shouldUseCodexModelList) {
      return codexModelOptions;
    }
    const fallback = activeProvider?.defaultModel.trim() ?? "";
    return fallback ? [fallback] : [];
  }, [activeProvider, codexModelOptions, shouldUseCodexModelList]);

  const providerModelPlaceholder =
    activeProvider?.defaultModel.trim() || t("aiAssistant.runtimeModel");

  useEffect(() => {
    if (modelOptions.length === 0) {
      return;
    }
    const current = modelValue.trim();
    if (current && modelOptions.includes(current)) {
      return;
    }
    setModelValue(modelOptions[0]);
  }, [modelOptions, modelValue]);

  useEffect(() => {
    const preferredReasoning = resolveProviderReasoning(activeProvider);
    if (!preferredReasoning || reasoningValue.trim()) {
      return;
    }
    setReasoningValue(preferredReasoning);
  }, [activeProvider, reasoningValue]);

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
            setMessages(detail.messages);
            setRuns(detail.runs);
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
        logAIAssistantPanel("hydrate failed", {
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
    async (
      value: string,
      options?: {
        taskHint?: ChatTaskHint;
        model?: string;
        reasoningEffort?: string;
      },
    ) => {
      try {
        if (sendBlockedReason) {
          throw new Error(sendBlockedReason);
        }

        logAIAssistantPanel("send requested", {
          currentThreadId,
          freshThreadRequested,
          activeProviderId: activeProvider?.id ?? null,
          pathname,
          messageLength: value.length,
          model: options?.model?.trim() || "",
          reasoningEffort: options?.reasoningEffort?.trim() || "",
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
            message: value,
            pageContext,
            model: options?.model?.trim() || undefined,
            reasoningEffort: options?.reasoningEffort?.trim() || undefined,
            taskHint: options?.taskHint,
          }),
        );

        logAIAssistantPanel("send accepted", {
          runId: result.run.id,
          threadId: result.thread.id,
          resumedThread: currentThreadId === result.thread.id,
          activeProviderId: activeProvider?.id ?? null,
          streamSessionId: result.streamSession.sessionId,
        });
        resetRunTracking(result.run.id);
        void connectRunStream(result.run.id);
        setFreshThreadRequested(false);
        setCurrentThreadId(result.thread.id);
        setMessages((items) =>
          currentThreadId === result.thread.id
            ? upsertMessage(upsertMessage(items, result.userMessage), result.assistantMessage)
            : [result.userMessage, result.assistantMessage],
        );
        setRuns((items) =>
          currentThreadId === result.thread.id ? upsertRun(items, result.run) : [result.run],
        );
      } catch (error) {
        logAIAssistantPanel("send failed", {
          currentThreadId,
          freshThreadRequested,
          activeProviderId: activeProvider?.id ?? null,
          error: error instanceof Error ? error.message : String(error),
        });
        const message =
          error instanceof Error
            ? localizeAIMessageText(error.message, t)
            : t("aiAssistant.requestFailed");
        setMessages((items) =>
          upsertMessage(items, createClientMessage("system", message, "error")),
        );
      }
    },
    [
      activeWorkspaceSessionId,
      activeProvider,
      connectRunStream,
      currentThreadId,
      freshThreadRequested,
      pathname,
      resetRunTracking,
      sendBlockedReason,
      setCurrentThreadId,
      setFreshThreadRequested,
      t,
    ],
  );

  if (!windowState.open || windowState.minimized) {
    return null;
  }

  return (
    <AIAssistantWindow
      windowState={windowState}
      windowPosition={windowPosition}
      pageTitle={sessionContext.pageTitle}
      messages={messages.map((message) => toUiMessage(message, t))}
      activeEvents={activeRunEvents}
      activeRunId={activeRunId}
      activeRunStatus={activeRunStatus}
      busy={loading || runtimeLoading || runningRun !== null}
      providerDisabledReason={providerDisabledReason}
      pendingConfirmPreview={null}
      onConfirmPending={() => undefined}
      onCancelPending={() => undefined}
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
      modelPlaceholder={providerModelPlaceholder}
      onModelChange={setModelValue}
      onReasoningChange={setReasoningValue}
    />
  );
}
