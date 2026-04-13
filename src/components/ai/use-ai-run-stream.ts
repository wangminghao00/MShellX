import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { TranslateFn } from "@i18n/messages";
import {
  getAIStreamDetail,
  submitAIActionResult,
  type PageActionRequest,
  type AIRunSnapshot,
  type AIRunStreamMessage,
  type AgentStep,
  type AgentRun,
  type ChatMessage,
  type RunEvent,
  type ToolCallRecord,
} from "@services/api/ai";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { logDebug, logInfo } from "@services/client/app-log";
import { ensureApiSuccess } from "@services/client/tauri-client";
import {
  buildPageContextSnapshot,
  dispatchAIPageAction,
} from "@hooks/ai/page-context-adapter";
import { useAIAssistantStore } from "@stores/assistant/use-ai-assistant-store";
import {
  applyRunSnapshot,
  createClientMessage,
  deriveProviderSessionState,
  type ProviderSessionState,
  upsertStreamingAssistantDelta,
  upsertMessage,
} from "./ai-message-adapter";

function logAIRunStream(message: string, details?: Record<string, unknown>) {
  logInfo("ai-run-stream", message, details);
}

function logAIRunStreamDebug(message: string, details?: Record<string, unknown>) {
  logDebug("ai-run-stream", message, details);
}

type UseAIRunStreamParams = {
  open: boolean;
  activeRunId: string | null;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setRuns: Dispatch<SetStateAction<AgentRun[]>>;
  setRunActivities: Dispatch<SetStateAction<Record<string, RunActivityState>>>;
  t: TranslateFn;
};

function normalizeProviderSessionState(
  value:
    | Partial<ProviderSessionState>
    | {
        sessionId?: unknown;
        resumed?: unknown;
        workspaceRoot?: unknown;
        threadSessionBound?: unknown;
        bindingMode?: unknown;
      }
    | null
    | undefined,
): ProviderSessionState | null {
  const sessionId = typeof value?.sessionId === "string" ? value.sessionId.trim() : "";
  if (!sessionId) {
    return null;
  }
  return {
    sessionId,
    resumed: value?.resumed === true,
    workspaceRoot: typeof value?.workspaceRoot === "string" ? value.workspaceRoot : "",
    threadSessionBound: value?.threadSessionBound === true,
    bindingMode: typeof value?.bindingMode === "string" ? value.bindingMode : "",
  };
}

export type RunActivityState = {
  steps: AgentStep[];
  toolCalls: ToolCallRecord[];
  events: RunEvent[];
  providerSession: ProviderSessionState | null;
  lastSeq: number;
};

async function awaitCurrentPageContextSnapshot() {
  const context = useAIAssistantStore.getState().context;
  return buildPageContextSnapshot(
    context.pagePath || "/",
    context.pageTitle || "MShellX",
    context.workspaceSessionId ?? null,
  );
}

function derivePageSwitched(
  beforeContext: Awaited<ReturnType<typeof awaitCurrentPageContextSnapshot>>,
  afterContext: Awaited<ReturnType<typeof awaitCurrentPageContextSnapshot>>,
) {
  if (
    beforeContext.pageId === afterContext.pageId &&
    beforeContext.pagePath === afterContext.pagePath
  ) {
    return null;
  }
  return {
    fromPageId: beforeContext.pageId,
    fromPagePath: beforeContext.pagePath,
    toPageId: afterContext.pageId,
    toPagePath: afterContext.pagePath,
  };
}

export function useAIRunStream({
  open,
  activeRunId,
  setMessages,
  setRuns,
  setRunActivities,
  t,
}: UseAIRunStreamParams) {
  const runSeqRef = useRef<Map<string, number>>(new Map());
  const activeStreamRunIdRef = useRef<string | null>(null);
  const activeStreamGenerationRef = useRef(0);
  const connectedRunIdRef = useRef<string | null>(null);
  const connectingRunIdRef = useRef<string | null>(null);
  const connectEpochRef = useRef(0);

  const applySnapshot = useCallback(
    (snapshot: AIRunSnapshot) => {
      const currentSeq = runSeqRef.current.get(snapshot.run.id) ?? 0;
      const nextSeq = Math.max(currentSeq, snapshot.lastSeq);
      logAIRunStreamDebug("apply snapshot", {
        runId: snapshot.run.id,
        status: snapshot.run.status,
        lastSeq: snapshot.lastSeq,
        nextSeq,
        steps: snapshot.steps.length,
        toolCalls: snapshot.toolCalls.length,
      });
      runSeqRef.current.set(snapshot.run.id, nextSeq);
      setRunActivities((items) => ({
        ...items,
        [snapshot.run.id]: {
          steps: snapshot.steps,
          toolCalls: snapshot.toolCalls,
          events: snapshot.events,
          providerSession: deriveProviderSessionState(snapshot.run),
          lastSeq: nextSeq,
        },
      }));
      applyRunSnapshot(snapshot, setRuns, setMessages);
    },
    [setMessages, setRunActivities, setRuns],
  );

  const refreshSnapshot = useCallback(
    async (runId: string) => {
      logAIRunStreamDebug("refresh snapshot requested", { runId });
      const snapshot = ensureApiSuccess(await getAIStreamDetail(runId));
      if (snapshot) {
        applySnapshot(snapshot);
      } else {
        logAIRunStreamDebug("refresh snapshot empty", { runId });
      }
      return snapshot;
    },
    [applySnapshot],
  );

  const markAssistantStatus = useCallback(
    (runId: string, status: string) => {
      setMessages((items) =>
        items.map((message) =>
          message.runId === runId && message.role === "assistant"
            ? { ...message, status }
            : message,
        ),
      );
    },
    [setMessages],
  );

  const markRunStatus = useCallback(
    (runId: string, status: AgentRun["status"], error = "") => {
      setRuns((items) =>
        items.map((run) => (run.id === runId ? { ...run, status, error } : run)),
      );
    },
    [setRuns],
  );

  const appendSystemError = useCallback(
    (runId: string, message: string) => {
      setMessages((items) =>
        upsertMessage(items, createClientMessage("system", message, "error", runId)),
      );
    },
    [setMessages],
  );

  const submitActionResult = useCallback(
    async (
      request: PageActionRequest,
      status: string,
      output: unknown,
      error = "",
      pageContext?: Awaited<ReturnType<typeof awaitCurrentPageContextSnapshot>>,
      pageSwitched: {
        fromPageId: string;
        fromPagePath: string;
        toPageId: string;
        toPagePath: string;
      } | null = null,
    ) => {
      const resolvedPageContext = pageContext ?? (await awaitCurrentPageContextSnapshot());
      await submitAIActionResult({
        runId: request.runId,
        actionId: request.actionId,
        status,
        output,
        error,
        pageContext: resolvedPageContext,
        pageSwitched,
      });
    },
    [],
  );

  const handleActionRequest = useCallback(
    async (request: PageActionRequest) => {
      logAIRunStream("action request received", {
        runId: request.runId,
        actionId: request.actionId,
        pageId: request.pageId,
        actionKey: request.actionKey,
        mutating: request.mutating,
        requiresConfirmation: request.requiresConfirmation,
      });

      if (request.requiresConfirmation) {
        const confirmed = window.confirm(
          `${request.title}\n\n${t("aiAssistant.confirmHint")}`,
        );
        if (!confirmed) {
          const pageContext = await awaitCurrentPageContextSnapshot();
          await submitActionResult(
            request,
            "rejected",
            {
              message: "User rejected action confirmation",
            },
            "Action rejected by user confirmation",
            pageContext,
            null,
          );
          return;
        }
      }

      try {
        const beforeContext = await awaitCurrentPageContextSnapshot();
        const output = await dispatchAIPageAction(request);
        const afterContext = await awaitCurrentPageContextSnapshot();
        await submitActionResult(
          request,
          "succeeded",
          output ?? {},
          "",
          afterContext,
          derivePageSwitched(beforeContext, afterContext),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const pageContext = await awaitCurrentPageContextSnapshot();
        await submitActionResult(request, "failed", { message }, message, pageContext, null);
      }
    },
    [submitActionResult, t],
  );

  const applyChunkMessage = useCallback(
    (event: Extract<AIRunStreamMessage, { type: "chunk" }>) => {
      const lastSeq = runSeqRef.current.get(event.runId) ?? 0;
      if (event.seq <= lastSeq) {
        logAIRunStreamDebug("ignore duplicate chunk", {
          runId: event.runId,
          seq: event.seq,
          lastSeq,
          payloadKind: event.payload.kind,
        });
        return;
      }

      logAIRunStreamDebug("chunk received", chunkLogDetails(event));
      runSeqRef.current.set(event.runId, event.seq);

      switch (event.payload.kind) {
        case "stepUpdated": {
          const step = event.payload.step;
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                steps: upsertStep(current.steps, step),
                toolCalls: current.toolCalls,
                events: current.events,
                providerSession: current.providerSession,
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "providerSelected": {
          const snapshot = event.payload.snapshot;
          setRuns((items) =>
            items.map((run) =>
              run.id === event.runId
                ? {
                    ...run,
                    providerSnapshot: snapshot,
                    status: run.status === "pending" ? "running" : run.status,
                  }
                : run,
            ),
          );
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "providerSession": {
          const providerSession = normalizeProviderSessionState({
            sessionId: event.payload.sessionId,
            resumed: event.payload.resumed,
            workspaceRoot: event.payload.workspaceRoot,
            threadSessionBound: event.payload.threadSessionBound,
            bindingMode: event.payload.bindingMode,
          });
          setRuns((items) =>
            items.map((run) =>
              run.id === event.runId
                ? {
                    ...run,
                    runtimeMetadata: {
                      ...run.runtimeMetadata,
                      ...(providerSession
                        ? {
                            codexSessionId: providerSession.sessionId,
                            sessionResumed: providerSession.resumed,
                            workspaceRoot: providerSession.workspaceRoot,
                            threadSessionBound: providerSession.threadSessionBound,
                            threadSessionBindingMode: providerSession.bindingMode,
                          }
                        : {}),
                    },
                  }
                : run,
            ),
          );
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                providerSession,
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "providerEvent": {
          const providerEvent = {
            category: event.payload.category,
            title: event.payload.title,
            detail: event.payload.detail,
            data: event.payload.data,
          };
          const runtimePatch =
            providerEvent.data && typeof providerEvent.data === "object"
              ? (providerEvent.data as Record<string, unknown>)
              : null;
          if (runtimePatch) {
            setRuns((items) =>
              items.map((run) =>
                run.id === event.runId
                  ? {
                      ...run,
                      runtimeMetadata: {
                        ...run.runtimeMetadata,
                        ...(typeof runtimePatch.effectiveModel === "string"
                          ? { effectiveModel: runtimePatch.effectiveModel }
                          : {}),
                        ...(typeof runtimePatch.effectiveReasoningEffort === "string"
                          ? { effectiveReasoningEffort: runtimePatch.effectiveReasoningEffort }
                          : {}),
                        ...(typeof runtimePatch.effectiveSandboxMode === "string"
                          ? { effectiveSandboxMode: runtimePatch.effectiveSandboxMode }
                          : {}),
                        ...(typeof runtimePatch.effectiveApprovalPolicy === "string"
                          ? { effectiveApprovalPolicy: runtimePatch.effectiveApprovalPolicy }
                          : {}),
                        ...(typeof runtimePatch.codexConfigHash === "string"
                          ? { codexConfigHash: runtimePatch.codexConfigHash }
                          : {}),
                        ...(typeof runtimePatch.codexLoopStepCount === "number"
                          ? { codexLoopStepCount: runtimePatch.codexLoopStepCount }
                          : {}),
                        ...(typeof runtimePatch.threadSessionBound === "boolean"
                          ? { threadSessionBound: runtimePatch.threadSessionBound }
                          : {}),
                        ...(typeof runtimePatch.bindingMode === "string"
                          ? { threadSessionBindingMode: runtimePatch.bindingMode }
                          : {}),
                      },
                    }
                  : run,
              ),
            );
          }
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            const nextProviderSession =
              normalizeProviderSessionState(current.providerSession) ??
              normalizeProviderSessionState({
                sessionId: runtimePatch?.sessionId,
                resumed: runtimePatch?.resumed,
                workspaceRoot: runtimePatch?.workspaceRoot,
                threadSessionBound: runtimePatch?.threadSessionBound,
                bindingMode: runtimePatch?.bindingMode,
              });
            return {
              ...items,
              [event.runId]: {
                ...current,
                events: upsertRunEvent(current.events, {
                  id: `live-${event.runId}-${event.seq}`,
                  runId: event.runId,
                  seq: event.seq,
                  ...providerEvent,
                  createdAt: Date.now(),
                }),
                providerSession: nextProviderSession
                  ? {
                      ...nextProviderSession,
                      ...(typeof runtimePatch?.threadSessionBound === "boolean"
                        ? { threadSessionBound: runtimePatch.threadSessionBound }
                        : {}),
                      ...(typeof runtimePatch?.bindingMode === "string"
                        ? { bindingMode: runtimePatch.bindingMode }
                        : {}),
                    }
                  : current.providerSession,
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "pageSwitched": {
          const pageSwitchEvent = event.payload.event;
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                events: upsertRunEvent(current.events, {
                  id: `live-${event.runId}-${event.seq}`,
                  runId: event.runId,
                  seq: event.seq,
                  category: "page_switched",
                  title:
                    pageSwitchEvent.toPagePath ||
                    pageSwitchEvent.toPageId ||
                    pageSwitchEvent.fromPagePath ||
                    pageSwitchEvent.fromPageId ||
                    event.payload.kind,
                  detail: `${pageSwitchEvent.fromPagePath} -> ${pageSwitchEvent.toPagePath}`,
                  data: pageSwitchEvent,
                  createdAt: Date.now(),
                }),
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "actionRequest": {
          const request = event.payload.request;
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                events: upsertRunEvent(current.events, {
                  id: `live-${event.runId}-${event.seq}`,
                  runId: event.runId,
                  seq: event.seq,
                  category: "action_requested",
                  title: request.title,
                  detail: request.actionKey,
                  data: request,
                  createdAt: Date.now(),
                }),
                lastSeq: event.seq,
              },
            };
          });
          void handleActionRequest(request);
          return;
        }
        case "actionStatus": {
          const actionStatus = event.payload;
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                events: upsertRunEvent(current.events, {
                  id: `live-${event.runId}-${event.seq}`,
                  runId: event.runId,
                  seq: event.seq,
                  category: "action_status",
                  title: actionStatus.status,
                  detail: actionStatus.actionId,
                  data: {
                    actionId: actionStatus.actionId,
                    status: actionStatus.status,
                    output: actionStatus.output,
                    error: actionStatus.error,
                  },
                  createdAt: Date.now(),
                }),
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "textDelta": {
          const delta = event.payload.delta;
          setMessages((items) => upsertStreamingAssistantDelta(items, event.runId, delta));
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                lastSeq: event.seq,
              },
            };
          });
          return;
        }
        case "toolCall":
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                lastSeq: event.seq,
              },
            };
          });
          return;
        case "toolResult":
          setRunActivities((items) => {
            const current = items[event.runId] ?? EMPTY_ACTIVITY_STATE;
            return {
              ...items,
              [event.runId]: {
                ...current,
                lastSeq: event.seq,
              },
            };
          });
          return;
      }
    },
    [setMessages, setRunActivities, setRuns],
  );

  const handleEvent = useCallback(
    async (event: AIRunStreamMessage) => {
      if (!activeStreamRunIdRef.current) {
        logAIRunStreamDebug("ignore event with no active run", {
          runId: event.runId,
          sessionId: event.sessionId,
          generation: event.generation,
          type: event.type,
        });
        return;
      }
      if (activeStreamRunIdRef.current && event.sessionId !== activeStreamRunIdRef.current) {
        logAIRunStreamDebug("ignore event for inactive session", {
          activeRunId: activeStreamRunIdRef.current,
          eventSessionId: event.sessionId,
          activeGeneration: activeStreamGenerationRef.current,
          eventGeneration: event.generation,
          type: event.type,
        });
        return;
      }
      if (
        activeStreamGenerationRef.current > 0 &&
        event.generation !== activeStreamGenerationRef.current
      ) {
        logAIRunStreamDebug("ignore event for inactive generation", {
          activeRunId: activeStreamRunIdRef.current,
          activeGeneration: activeStreamGenerationRef.current,
          eventRunId: event.runId,
          eventSessionId: event.sessionId,
          eventGeneration: event.generation,
          type: event.type,
        });
        return;
      }

      logAIRunStreamDebug("event received", eventLogDetails(event));
      switch (event.type) {
        case "chunk":
          applyChunkMessage(event);
          return;
        case "done":
          markRunStatus(event.runId, "succeeded");
          markAssistantStatus(event.runId, "done");
          await refreshSnapshot(event.runId);
          return;
        case "cancel":
          markRunStatus(event.runId, "canceled");
          markAssistantStatus(event.runId, "error");
          await refreshSnapshot(event.runId);
          return;
        case "error":
          markRunStatus(event.runId, "failed", event.message);
          markAssistantStatus(event.runId, "error");
          appendSystemError(event.runId, event.message);
          await refreshSnapshot(event.runId);
          return;
      }
    },
    [
      appendSystemError,
      applyChunkMessage,
      markAssistantStatus,
      markRunStatus,
      refreshSnapshot,
    ],
  );

  const connectRunStream = useCallback(
    async (runId: string | null) => {
        if (runId && (connectedRunIdRef.current === runId || connectingRunIdRef.current === runId)) {
        activeStreamRunIdRef.current = runId;
        logAIRunStreamDebug("connect stream skipped", { runId });
        return;
      }
      if (
        runId === null &&
        connectedRunIdRef.current === null &&
        connectingRunIdRef.current === null
      ) {
        activeStreamRunIdRef.current = null;
        activeStreamGenerationRef.current = 0;
        logAIRunStreamDebug("connect stream skipped", { runId });
        return;
      }

      const epoch = connectEpochRef.current + 1;
      connectEpochRef.current = epoch;
      logAIRunStreamDebug("connect stream requested", { runId });
      activeStreamRunIdRef.current = runId;
      activeStreamGenerationRef.current = 0;
      connectingRunIdRef.current = runId;

      try {
        const generation = await appWebSocketClient.setAIRunStream(runId);
        if (connectEpochRef.current !== epoch) {
          return;
        }
        activeStreamGenerationRef.current = generation;
        if (generation > 0) {
          await appWebSocketClient.waitForSlotReady("ai-run-stream", generation);
        }
        if (connectEpochRef.current !== epoch) {
          return;
        }

        if (runId) {
          try {
            await refreshSnapshot(runId);
            if (connectEpochRef.current !== epoch) {
              return;
            }
          } catch (error) {
            console.warn("[ai-run-stream] load snapshot failed", {
              runId,
              error,
            });
          }
        }
        connectedRunIdRef.current = runId;
        logAIRunStreamDebug("connect stream ready", {
          runId,
          generation,
        });
      } catch (error) {
        activeStreamGenerationRef.current = 0;
        connectedRunIdRef.current = null;
        console.warn("[ai-run-stream] subscribe failed", {
          runId,
          error,
        });
      } finally {
        if (connectingRunIdRef.current === runId) {
          connectingRunIdRef.current = null;
        }
      }
    },
    [refreshSnapshot],
  );

  useEffect(() => {
    const unsubscribe = appWebSocketClient.subscribeAIRunStream((event) => {
      void handleEvent(event);
    });
    return unsubscribe;
  }, [handleEvent]);

  useEffect(() => {
    if (!open) {
      void connectRunStream(null);
      return;
    }
    void connectRunStream(activeRunId);
  }, [activeRunId, connectRunStream, open]);

  return {
    clearRunTracking: () => {
      runSeqRef.current.clear();
      connectEpochRef.current += 1;
      activeStreamRunIdRef.current = null;
      activeStreamGenerationRef.current = 0;
      connectedRunIdRef.current = null;
      connectingRunIdRef.current = null;
    },
    resetRunTracking: (runId: string) => {
      runSeqRef.current.delete(runId);
      if (connectedRunIdRef.current === runId) {
        connectedRunIdRef.current = null;
      }
    },
    connectRunStream,
  };
}

function eventLogDetails(event: AIRunStreamMessage): Record<string, unknown> {
  if (event.type === "chunk") {
    return chunkLogDetails(event);
  }
  if (event.type === "error") {
    return {
      type: event.type,
      runId: event.runId,
      sessionId: event.sessionId,
      message: event.message,
    };
  }
  return {
    type: event.type,
    runId: event.runId,
    sessionId: event.sessionId,
  };
}

function chunkLogDetails(
  event: Extract<AIRunStreamMessage, { type: "chunk" }>,
): Record<string, unknown> {
  switch (event.payload.kind) {
    case "stepUpdated":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        stepId: event.payload.step.id,
        stepType: event.payload.step.stepType,
        stepStatus: event.payload.step.status,
        title: event.payload.step.title,
      };
    case "providerSelected":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        providerId: event.payload.snapshot.providerId ?? null,
        providerKind: event.payload.snapshot.providerKind ?? null,
        modelSnapshot: event.payload.snapshot.modelSnapshot,
        reasoningSnapshot: event.payload.snapshot.reasoningSnapshot,
      };
    case "providerSession":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        providerSessionId: event.payload.sessionId,
        resumed: event.payload.resumed,
        workspaceRoot: event.payload.workspaceRoot,
      };
    case "providerEvent":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        category: event.payload.category,
        title: event.payload.title,
      };
    case "pageSwitched":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        fromPagePath: event.payload.event.fromPagePath,
        toPagePath: event.payload.event.toPagePath,
      };
    case "actionRequest":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        actionId: event.payload.request.actionId,
        actionKey: event.payload.request.actionKey,
        pageId: event.payload.request.pageId,
      };
    case "actionStatus":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        actionId: event.payload.actionId,
        status: event.payload.status,
      };
    case "textDelta":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        deltaLength: event.payload.delta.length,
      };
    case "toolCall":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        callId: event.payload.call.id,
        toolName: event.payload.call.name,
      };
    case "toolResult":
      return {
        type: event.type,
        runId: event.runId,
        sessionId: event.sessionId,
        seq: event.seq,
        payloadKind: event.payload.kind,
        callId: event.payload.callId,
        toolName: event.payload.toolName,
        isError: event.payload.isError,
      };
  }
}

const EMPTY_ACTIVITY_STATE: RunActivityState = {
  steps: [],
  toolCalls: [],
  events: [],
  providerSession: null,
  lastSeq: 0,
};

function upsertStep(list: AgentStep[], step: AgentStep) {
  const index = list.findIndex((item) => item.id === step.id);
  const next =
    index === -1
      ? [...list, step]
      : list.map((item, itemIndex) => (itemIndex === index ? step : item));
  return [...next].sort((left, right) =>
    left.stepOrder === right.stepOrder
      ? left.startedAt - right.startedAt
      : left.stepOrder - right.stepOrder,
  );
}

function upsertRunEvent(list: RunEvent[], event: RunEvent) {
  const index = list.findIndex(
    (item) => item.id === event.id || (item.runId === event.runId && item.seq === event.seq),
  );
  const next =
    index === -1
      ? [...list, event]
      : list.map((item, itemIndex) => (itemIndex === index ? event : item));
  return [...next].sort((left, right) =>
    left.seq === right.seq ? left.createdAt - right.createdAt : left.seq - right.seq,
  );
}
