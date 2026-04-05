import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { TranslateFn } from "@i18n/messages";
import {
  getAIStreamDetail,
  type AIRunSnapshot,
  type AIRunStreamMessage,
  type AgentStep,
  type AgentRun,
  type ChatMessage,
  type RunEvent,
  type ToolCallRecord,
} from "@services/api/ai";
import { appWebSocketClient } from "@services/client/app-websocket-client";
import { logInfo } from "@services/client/app-log";
import { ensureApiSuccess } from "@services/client/tauri-client";
import {
  applyRunSnapshot,
  createClientMessage,
  deriveProviderSessionState,
  localizeAIMessageText,
  type ProviderSessionState,
  upsertMessage,
} from "./ai-message-adapter";

function logAIRunStream(message: string, details?: Record<string, unknown>) {
  logInfo("ai-run-stream", message, details);
}

type UseAIRunStreamParams = {
  open: boolean;
  activeRunId: string | null;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setRuns: Dispatch<SetStateAction<AgentRun[]>>;
  setRunActivities: Dispatch<SetStateAction<Record<string, RunActivityState>>>;
  t: TranslateFn;
};

export type RunActivityState = {
  steps: AgentStep[];
  toolCalls: ToolCallRecord[];
  events: RunEvent[];
  providerSession: ProviderSessionState | null;
  lastSeq: number;
};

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
  const connectedRunIdRef = useRef<string | null>(null);

  const applySnapshot = useCallback(
    (snapshot: AIRunSnapshot) => {
      logAIRunStream("apply snapshot", {
        runId: snapshot.run.id,
        status: snapshot.run.status,
        lastSeq: snapshot.lastSeq,
        steps: snapshot.steps.length,
        toolCalls: snapshot.toolCalls.length,
      });
      runSeqRef.current.set(snapshot.run.id, snapshot.lastSeq);
      setRunActivities((items) => ({
        ...items,
        [snapshot.run.id]: {
          steps: snapshot.steps,
          toolCalls: snapshot.toolCalls,
          events: snapshot.events,
          providerSession: deriveProviderSessionState(snapshot.run),
          lastSeq: snapshot.lastSeq,
        },
      }));
      applyRunSnapshot(snapshot, setRuns, setMessages);
    },
    [setMessages, setRunActivities, setRuns],
  );

  const refreshSnapshot = useCallback(
    async (runId: string) => {
      logAIRunStream("refresh snapshot requested", { runId });
      const snapshot = ensureApiSuccess(await getAIStreamDetail(runId));
      if (snapshot) {
        applySnapshot(snapshot);
      } else {
        logAIRunStream("refresh snapshot empty", { runId });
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
      const localized = localizeAIMessageText(message, t);
      setMessages((items) =>
        upsertMessage(items, createClientMessage("system", localized, "error", runId)),
      );
    },
    [setMessages, t],
  );

  const applyChunkMessage = useCallback(
    (event: Extract<AIRunStreamMessage, { type: "chunk" }>) => {
      const lastSeq = runSeqRef.current.get(event.runId) ?? 0;
      if (event.seq <= lastSeq) {
        logAIRunStream("ignore duplicate chunk", {
          runId: event.runId,
          seq: event.seq,
          lastSeq,
        });
        return;
      }

      logAIRunStream("chunk received", chunkLogDetails(event));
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
          const providerSession = {
            sessionId: event.payload.sessionId,
            resumed: event.payload.resumed,
            workspaceRoot: event.payload.workspaceRoot,
            mcpBridgeState: event.payload.mcpBridgeState,
          };
          setRuns((items) =>
            items.map((run) =>
              run.id === event.runId
                ? {
                    ...run,
                    runtimeMetadata: {
                      ...run.runtimeMetadata,
                      codexSessionId: providerSession.sessionId,
                      sessionResumed: providerSession.resumed,
                      workspaceRoot: providerSession.workspaceRoot,
                      mcpBridgeState: providerSession.mcpBridgeState,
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
                  ...providerEvent,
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
          setMessages((items) =>
            items.map((message) =>
              message.runId === event.runId && message.role === "assistant"
                ? {
                    ...message,
                    content: `${message.content}${delta}`,
                    status: "running",
                  }
                : message,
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
      if (activeStreamRunIdRef.current && event.sessionId !== activeStreamRunIdRef.current) {
        logAIRunStream("ignore event for inactive session", {
          activeRunId: activeStreamRunIdRef.current,
          eventSessionId: event.sessionId,
          type: event.type,
        });
        return;
      }

      logAIRunStream("event received", eventLogDetails(event));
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
      if (runId && connectedRunIdRef.current === runId) {
        activeStreamRunIdRef.current = runId;
        logAIRunStream("connect stream skipped", { runId });
        return;
      }

      logAIRunStream("connect stream requested", { runId });
      activeStreamRunIdRef.current = runId;

      if (runId) {
        try {
          await refreshSnapshot(runId);
        } catch (error) {
          console.warn("[ai-run-stream] load snapshot failed", {
            runId,
            error,
          });
        }
      }

      try {
        const generation = await appWebSocketClient.setAIRunStream(runId);
        if (generation > 0) {
          await appWebSocketClient.waitForSlotReady("ai-run-stream", generation);
        }
        connectedRunIdRef.current = runId;
        logAIRunStream("connect stream ready", {
          runId,
          generation,
        });
      } catch (error) {
        connectedRunIdRef.current = null;
        console.warn("[ai-run-stream] subscribe failed", {
          runId,
          error,
        });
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
      activeStreamRunIdRef.current = null;
      connectedRunIdRef.current = null;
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
        mcpBridgeState: event.payload.mcpBridgeState,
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
