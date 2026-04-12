"use client";

import { getRealtimeConfig } from "@services/api/realtime";
import { logDebug, logInfo } from "@services/client/app-log";
import { ensureApiValue } from "@services/client/tauri-client";
import {
  SLOT_AI_RUN_STREAM,
  type AIRunStreamSocketMessage,
  emitToListeners,
  parseIncomingMessage,
  SLOT_ACTIVE_TERMINAL,
  SLOT_PROCESS_MANAGER_DETAIL,
  SLOT_SCHEDULER_EVENTS,
  SLOT_SYSTEM_INFO_DETAIL,
  SLOT_WORKSPACE_SUMMARY,
  type MonitorSocketMessage,
  type SchedulerSocketMessage,
  type SessionStatusMessage,
  type SocketConnectionState,
  type SubscribeFrame,
  type TerminalSocketMessage,
  type WebSocketConfig,
} from "./app-websocket-types";

export type {
  AIRunStreamSocketMessage,
  MonitorSocketMessage,
  SchedulerSocketMessage,
  SessionStatusMessage,
  SocketConnectionState,
  TerminalEventPayload,
  TerminalSocketMessage,
} from "./app-websocket-types";

function logAIRunWebSocket(message: string, details?: Record<string, unknown>) {
  logInfo("ai-run-ws", message, details);
}

class AppWebSocketClient {
  private socket: WebSocket | null = null;
  private config: WebSocketConfig | null = null;
  private connectPromise: Promise<void> | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private closedByUser = false;
  private state: SocketConnectionState = "closed";
  private pingTimer: number | null = null;
  private terminalListeners = new Set<(event: TerminalSocketMessage) => void>();
  private monitorListeners = new Set<(event: MonitorSocketMessage) => void>();
  private schedulerListeners = new Set<(event: SchedulerSocketMessage) => void>();
  private aiRunStreamListeners = new Set<(event: AIRunStreamSocketMessage) => void>();
  private sessionStatusListeners = new Set<(event: SessionStatusMessage) => void>();
  private stateListeners = new Set<(state: SocketConnectionState) => void>();
  private slotSubscriptions = new Map<string, SubscribeFrame>();
  private slotGenerations = new Map<string, number>();
  private slotReadyGenerations = new Map<string, number>();
  private slotReadyWaiters = new Map<
    string,
    {
      generation: number;
      promise: Promise<number>;
      resolve: (generation: number) => void;
      reject: (error: Error) => void;
    }
  >();
  private activeTerminalViewSessionId: string | null = null;
  private activeTerminalViewGeneration = 0;
  private activeTerminalViewRefCount = 0;
  private activeTerminalViewReleaseTimer: number | null = null;
  private schedulerEventsRefCount = 0;
  private aiRunStreamSessionId: string | null = null;
  private aiRunStreamGeneration = 0;

  getState() {
    return this.state;
  }
  subscribeTerminal(listener: (event: TerminalSocketMessage) => void) {
    this.terminalListeners.add(listener);
    void this.ensureConnected().catch(() => undefined);
    return () => {
      this.terminalListeners.delete(listener);
    };
  }
  subscribeMonitor(listener: (event: MonitorSocketMessage) => void) {
    this.monitorListeners.add(listener);
    void this.ensureConnected().catch(() => undefined);
    return () => {
      this.monitorListeners.delete(listener);
    };
  }
  subscribeScheduler(listener: (event: SchedulerSocketMessage) => void) {
    this.schedulerListeners.add(listener);
    this.schedulerEventsRefCount += 1;
    if (this.schedulerEventsRefCount === 1) {
      void this.setSchedulerEvents(true).catch(() => undefined);
    } else {
      void this.ensureConnected().catch(() => undefined);
    }
    return () => {
      this.schedulerListeners.delete(listener);
      this.schedulerEventsRefCount = Math.max(0, this.schedulerEventsRefCount - 1);
      if (this.schedulerEventsRefCount === 0) {
        void this.setSchedulerEvents(false).catch(() => undefined);
      }
    };
  }
  subscribeAIRunStream(listener: (event: AIRunStreamSocketMessage) => void) {
    this.aiRunStreamListeners.add(listener);
    void this.ensureConnected().catch(() => undefined);
    return () => {
      this.aiRunStreamListeners.delete(listener);
    };
  }
  subscribeSessionStatus(listener: (event: SessionStatusMessage) => void) {
    this.sessionStatusListeners.add(listener);
    void this.ensureConnected().catch(() => undefined);
    return () => {
      this.sessionStatusListeners.delete(listener);
    };
  }
  subscribeState(listener: (state: SocketConnectionState) => void) {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }
  async sendTerminalWrite(sessionId: string, data: string) {
    if (!data) {
      return;
    }
    await this.sendJson({
      type: "terminalWrite",
      sessionId,
      data,
    });
  }
  async sendTerminalResize(sessionId: string, rows: number, cols: number) {
    await this.sendJson({
      type: "terminalResize",
      sessionId,
      rows,
      cols,
    });
  }

  async setActiveTerminalView(sessionId?: string | null) {
    if (this.activeTerminalViewReleaseTimer !== null) {
      window.clearTimeout(this.activeTerminalViewReleaseTimer);
      this.activeTerminalViewReleaseTimer = null;
    }
    if (!sessionId) {
      this.activeTerminalViewSessionId = null;
      this.activeTerminalViewGeneration = 0;
       this.activeTerminalViewRefCount = 0;
      await this.clearSlot(SLOT_ACTIVE_TERMINAL);
      return 0;
    }
    if (this.activeTerminalViewSessionId === sessionId) {
      return this.activeTerminalViewGeneration;
    }
    const generation = this.nextGeneration(SLOT_ACTIVE_TERMINAL);
    this.activeTerminalViewSessionId = sessionId;
    this.activeTerminalViewGeneration = generation;
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_ACTIVE_TERMINAL,
      sessionId,
      generation,
    });
    return generation;
  }

  async acquireActiveTerminalView(sessionId: string) {
    if (this.activeTerminalViewReleaseTimer !== null) {
      window.clearTimeout(this.activeTerminalViewReleaseTimer);
      this.activeTerminalViewReleaseTimer = null;
    }
    const generation = await this.setActiveTerminalView(sessionId);
    this.activeTerminalViewRefCount += 1;
    let released = false;

    return {
      generation,
      release: async () => {
        if (released || this.activeTerminalViewSessionId !== sessionId) {
          return;
        }
        released = true;
        this.activeTerminalViewRefCount = Math.max(
          0,
          this.activeTerminalViewRefCount - 1,
        );
        if (this.activeTerminalViewRefCount > 0) {
          return;
        }
        this.activeTerminalViewReleaseTimer = window.setTimeout(() => {
          if (
            this.activeTerminalViewRefCount === 0 &&
            this.activeTerminalViewSessionId === sessionId
          ) {
            void this.setActiveTerminalView(null);
          }
        }, 120);
      },
    };
  }

  async setWorkspaceSummary(options?: { sessionId?: string | null; intervalMs?: number } | null) {
    if (!options?.sessionId) {
      await this.clearSlot(SLOT_WORKSPACE_SUMMARY);
      return 0;
    }
    const generation = this.nextGeneration(SLOT_WORKSPACE_SUMMARY);
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_WORKSPACE_SUMMARY,
      sessionId: options.sessionId,
      generation,
      intervalMs: options.intervalMs,
    });
    return generation;
  }

  async setSystemInfoDetail(options?: { sessionId?: string | null; intervalMs?: number } | null) {
    if (!options?.sessionId) {
      await this.clearSlot(SLOT_SYSTEM_INFO_DETAIL);
      return 0;
    }
    const generation = this.nextGeneration(SLOT_SYSTEM_INFO_DETAIL);
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_SYSTEM_INFO_DETAIL,
      sessionId: options.sessionId,
      generation,
      intervalMs: options.intervalMs,
    });
    return generation;
  }

  async setProcessManagerDetail(options?: {
    sessionId?: string | null;
    intervalMs?: number;
    query?: string;
    sortKey?: string;
    sortDirection?: string;
    statusFilter?: string;
    page?: number;
    pageSize?: number;
    includePortsForCurrentPage?: boolean;
  } | null) {
    if (!options?.sessionId) {
      await this.clearSlot(SLOT_PROCESS_MANAGER_DETAIL);
      return 0;
    }
    const generation = this.nextGeneration(SLOT_PROCESS_MANAGER_DETAIL);
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_PROCESS_MANAGER_DETAIL,
      sessionId: options.sessionId,
      generation,
      intervalMs: options.intervalMs,
      query: options.query,
      sortKey: options.sortKey,
      sortDirection: options.sortDirection,
      statusFilter: options.statusFilter,
      page: options.page,
      pageSize: options.pageSize,
      includePortsForCurrentPage: options.includePortsForCurrentPage,
    });
    return generation;
  }

  async setSchedulerEvents(enabled: boolean) {
    if (!enabled) {
      this.schedulerEventsRefCount = 0;
      await this.clearSlot(SLOT_SCHEDULER_EVENTS);
      return 0;
    }
    const generation = this.nextGeneration(SLOT_SCHEDULER_EVENTS);
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_SCHEDULER_EVENTS,
      sessionId: "scheduler",
      generation,
    });
    return generation;
  }

  async setAIRunStream(sessionId?: string | null) {
    if (!sessionId) {
      logDebug("ai-run-ws", "clear subscription requested");
      this.aiRunStreamSessionId = null;
      this.aiRunStreamGeneration = 0;
      await this.clearSlot(SLOT_AI_RUN_STREAM);
      return 0;
    }
    if (this.aiRunStreamSessionId === sessionId) {
      logDebug("ai-run-ws", "reuse subscription", {
        sessionId,
        generation: this.aiRunStreamGeneration,
      });
      return this.aiRunStreamGeneration;
    }
    const generation = this.nextGeneration(SLOT_AI_RUN_STREAM);
    logDebug("ai-run-ws", "subscribe requested", {
      sessionId,
      generation,
    });
    this.aiRunStreamSessionId = sessionId;
    this.aiRunStreamGeneration = generation;
    await this.upsertSlot({
      type: "subscribe",
      slotId: SLOT_AI_RUN_STREAM,
      sessionId,
      generation,
    });
    return generation;
  }

  async waitForSlotReady(slotId: string, generation: number) {
    await this.ensureConnected();
    if (this.slotReadyGenerations.get(slotId) === generation) {
      return generation;
    }
    return this.prepareSlotReadyWaiter(slotId, generation).promise;
  }

  setTerminalSessionPaused(..._args: [string, boolean]) {
    void _args;
    // No-op in native websocket mode. Only the active terminal slot receives live data.
  }

  async ensureConnected() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = this.openAndAuthenticate().finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  close() {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPingLoop();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.setState("closed");
  }

  private async getConfig() {
    this.config = ensureApiValue(await getRealtimeConfig());
    return this.config;
  }

  private async openAndAuthenticate() {
    const config = await this.getConfig();
    this.setState("connecting");

    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(config.url);
      let settled = false;
      const authTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.close();
        reject(new Error("WebSocket auth timed out"));
      }, 5000);

      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(authTimer);
        if (error) {
          this.config = null;
          this.socket = null;
          reject(error);
        } else {
          resolve();
        }
      };

      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: "auth",
            token: config.token,
            windowId: config.windowId,
          }),
        );
      };

      socket.onmessage = (event) => {
        if (!settled) {
          const payload = parseIncomingMessage(event.data);
          if (!payload || payload.type !== "auth") {
            return;
          }
          if (!payload.ok) {
            finish(new Error("WebSocket auth failed"));
            return;
          }
          this.bindSocket(socket);
          finish();
          return;
        }
        this.handleMessage(event.data);
      };

      socket.onerror = () => {
        finish(new Error("WebSocket connect failed"));
      };

      socket.onclose = () => {
        if (!settled) {
          finish(new Error("WebSocket closed before auth"));
          return;
        }
        this.handleSocketClosed();
      };
    });
  }

  private bindSocket(socket: WebSocket) {
    this.socket = socket;
    this.closedByUser = false;
    this.reconnectAttempts = 0;
    this.slotReadyGenerations.clear();
    this.setState("open");
    this.flushSubscriptions();
    this.startPingLoop();

    socket.onmessage = (event) => {
      this.handleMessage(event.data);
    };

    socket.onclose = () => {
      this.handleSocketClosed();
    };
  }

  private handleMessage(raw: unknown) {
    const message = parseIncomingMessage(raw);
    if (!message) return;

    switch (message.type) {
      case "terminalSnapshot":
      case "terminalEvent":
        emitToListeners(this.terminalListeners, message);
        return;
      case "monitorSummary":
      case "monitorSystemInfoDetail":
      case "monitorProcessDetail":
        emitToListeners(this.monitorListeners, message);
        return;
      case "schedulerEvent":
        emitToListeners(this.schedulerListeners, message);
        return;
      case "chunk":
      case "done":
      case "cancel":
        if ("slotId" in message && message.slotId === SLOT_AI_RUN_STREAM) {
          if (!this.shouldDeliverAiRunMessage(message)) {
            logDebug("ai-run-ws", "ignore stale message", aiRunMessageLogDetails(message));
            return;
          }
          if (message.type === "chunk") {
            logDebug("ai-run-ws", "message received", aiRunMessageLogDetails(message));
          } else {
            logAIRunWebSocket("message received", aiRunMessageLogDetails(message));
          }
        }
        emitToListeners(this.aiRunStreamListeners, message);
        return;
      case "error":
        if ("slotId" in message && message.slotId === SLOT_AI_RUN_STREAM) {
          if (!this.shouldDeliverAiRunMessage(message)) {
            logDebug("ai-run-ws", "ignore stale message", aiRunMessageLogDetails(message));
            return;
          }
          logAIRunWebSocket("message received", aiRunMessageLogDetails(message));
          emitToListeners(this.aiRunStreamListeners, message);
          return;
        }
        return;
      case "sessionStatus":
        emitToListeners(this.sessionStatusListeners, message);
        return;
      case "pong":
      case "auth":
        return;
      case "subscribed":
        const expectedGeneration = this.slotSubscriptions.get(message.slotId)?.generation ?? 0;
        if (!expectedGeneration || expectedGeneration !== message.generation) {
          if (message.slotId === SLOT_AI_RUN_STREAM) {
            logDebug("ai-run-ws", "ignore stale subscribed", { slotId: message.slotId, generation: message.generation, expectedGeneration });
          }
          return;
        }
        if (message.slotId === SLOT_AI_RUN_STREAM) {
          logAIRunWebSocket("subscription ready", { slotId: message.slotId, generation: message.generation });
        }
        this.slotReadyGenerations.set(message.slotId, message.generation);
        this.resolveSlotWaiter(message.slotId, message.generation);
        return;
      case "unsubscribed":
        if (this.slotSubscriptions.has(message.slotId)) {
          if (message.slotId === SLOT_AI_RUN_STREAM) {
            logDebug("ai-run-ws", "ignore stale unsubscribed", { slotId: message.slotId });
          }
          return;
        }
        if (message.slotId === SLOT_AI_RUN_STREAM) {
          logAIRunWebSocket("subscription removed", { slotId: message.slotId });
        }
        this.slotReadyGenerations.delete(message.slotId);
        this.rejectSlotWaiter(message.slotId, "Subscription was removed");
        return;
      case "realtimeError":
        console.error("Realtime websocket error:", message.message);
        return;
    }
  }

  private async upsertSlot(frame: SubscribeFrame) {
    this.slotSubscriptions.set(frame.slotId, frame);
    await this.sendJson(frame);
  }

  private async clearSlot(slotId: string) {
    this.slotSubscriptions.delete(slotId);
    this.slotReadyGenerations.delete(slotId);
    this.rejectSlotWaiter(slotId, "Subscription cleared");
    if (slotId === SLOT_AI_RUN_STREAM) {
      this.aiRunStreamSessionId = null;
      this.aiRunStreamGeneration = 0;
    }
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    this.socket.send(
      JSON.stringify({
        type: "unsubscribe",
        slotId,
      }),
    );
  }

  private async sendJson(frame: object) {
    await this.ensureConnected();
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket is not connected");
    }
    socket.send(JSON.stringify(frame));
  }

  private flushSubscriptions() {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }
    for (const frame of this.slotSubscriptions.values()) {
      socket.send(JSON.stringify(frame));
    }
  }

  private nextGeneration(slotId: string) {
    const next = (this.slotGenerations.get(slotId) ?? 0) + 1;
    this.slotGenerations.set(slotId, next);
    return next;
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      const socket = this.socket;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return;
      }
      socket.send(
        JSON.stringify({
          type: "ping",
          ts: Date.now(),
        }),
      );
    }, 15_000);
  }

  private stopPingLoop() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private handleSocketClosed() {
    this.stopPingLoop();
    this.socket = null;
    this.config = null;
    this.slotReadyGenerations.clear();
    this.rejectAllSlotWaiters("WebSocket closed before subscription was confirmed");
    this.setState("closed");

    if (!this.closedByUser) {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) {
      return;
    }
    const delay = Math.min(5_000, 300 * 2 ** Math.min(this.reconnectAttempts, 4));
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensureConnected().catch(() => {
        this.scheduleReconnect();
      });
    }, delay);
  }

  private setState(next: SocketConnectionState) {
    if (this.state === next) return;
    this.state = next;
    emitToListeners(this.stateListeners, next);
  }

  private prepareSlotReadyWaiter(slotId: string, generation: number) {
    const existing = this.slotReadyWaiters.get(slotId);
    if (existing && existing.generation === generation) {
      return existing;
    }
    if (existing) {
      existing.reject(new Error(`Subscription generation changed for ${slotId}`));
      this.slotReadyWaiters.delete(slotId);
    }

    let resolve!: (generation: number) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<number>((innerResolve, innerReject) => {
      resolve = innerResolve;
      reject = innerReject;
    });
    const waiter = { generation, promise, resolve, reject };
    this.slotReadyWaiters.set(slotId, waiter);
    return waiter;
  }

  private resolveSlotWaiter(slotId: string, generation: number) {
    const waiter = this.slotReadyWaiters.get(slotId);
    if (!waiter || waiter.generation !== generation) {
      return;
    }
    waiter.resolve(generation);
    this.slotReadyWaiters.delete(slotId);
  }

  private rejectSlotWaiter(slotId: string, message: string) {
    const waiter = this.slotReadyWaiters.get(slotId);
    if (!waiter) {
      return;
    }
    waiter.reject(new Error(message));
    this.slotReadyWaiters.delete(slotId);
  }

  private rejectAllSlotWaiters(message: string) {
    for (const waiter of this.slotReadyWaiters.values()) {
      waiter.reject(new Error(message));
    }
    this.slotReadyWaiters.clear();
  }

  private shouldDeliverAiRunMessage(message: AIRunStreamSocketMessage) {
    if (message.slotId !== SLOT_AI_RUN_STREAM) return true;
    if (!this.aiRunStreamSessionId) return false;
    if (this.aiRunStreamGeneration > 0 && message.generation !== this.aiRunStreamGeneration) return false;
    if (message.sessionId !== this.aiRunStreamSessionId) return false;
    return true;
  }
}

export const appWebSocketClient = new AppWebSocketClient();

function aiRunMessageLogDetails(message: AIRunStreamSocketMessage): Record<string, unknown> {
  if (message.type === "chunk") {
    const base = {
      type: message.type,
      runId: message.runId,
      sessionId: message.sessionId,
      generation: message.generation,
      seq: message.seq,
      payloadKind: message.payload.kind,
    };
    switch (message.payload.kind) {
      case "stepUpdated":
        return {
          ...base,
          stepId: message.payload.step.id,
          stepType: message.payload.step.stepType,
          stepStatus: message.payload.step.status,
          title: message.payload.step.title,
        };
      case "providerSelected":
        return {
          ...base,
          providerId: message.payload.snapshot.providerId ?? null,
          providerKind: message.payload.snapshot.providerKind ?? null,
          modelSnapshot: message.payload.snapshot.modelSnapshot,
          reasoningSnapshot: message.payload.snapshot.reasoningSnapshot,
        };
      case "providerSession":
        return {
          ...base,
          providerSessionId: message.payload.sessionId,
          resumed: message.payload.resumed,
          workspaceRoot: message.payload.workspaceRoot,
          threadSessionBound: message.payload.threadSessionBound,
          bindingMode: message.payload.bindingMode,
        };
      case "providerEvent":
        return {
          ...base,
          category: message.payload.category,
          title: message.payload.title,
        };
      case "pageSwitched":
        return {
          ...base,
          fromPagePath: message.payload.event.fromPagePath,
          toPagePath: message.payload.event.toPagePath,
        };
      case "actionRequest":
        return {
          ...base,
          actionId: message.payload.request.actionId,
          actionKey: message.payload.request.actionKey,
          pageId: message.payload.request.pageId,
        };
      case "actionStatus":
        return {
          ...base,
          actionId: message.payload.actionId,
          status: message.payload.status,
        };
      case "textDelta":
        return {
          ...base,
          deltaLength: message.payload.delta.length,
        };
      case "toolCall":
        return {
          ...base,
          callId: message.payload.call.id,
          toolName: message.payload.call.name,
        };
      case "toolResult":
        return {
          ...base,
          callId: message.payload.callId,
          toolName: message.payload.toolName,
          isError: message.payload.isError,
        };
    }
  }

  if (message.type === "error") {
    return {
      type: message.type,
      runId: message.runId,
      sessionId: message.sessionId,
      generation: message.generation,
      message: message.message,
    };
  }

  return {
    type: message.type,
    runId: message.runId,
    sessionId: message.sessionId,
    generation: message.generation,
  };
}
