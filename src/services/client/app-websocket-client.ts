"use client";

import {
  type MonitorSummarySnapshot,
  type ProcessDetailPage,
  type SystemInfoSnapshot,
} from "@services/api/monitoring";
import { getRealtimeConfig, type RealtimeConfig } from "@services/api/realtime";
import { ensureApiValue } from "@services/client/tauri-client";

type WebSocketConfig = RealtimeConfig;

export type SocketConnectionState = "connecting" | "open" | "closed";

export type TerminalEventPayload = {
  seq: number;
  sessionId: string;
  kind: "output" | "error" | "status";
  data: string;
};

export type TerminalSocketMessage =
  | {
      type: "terminalSnapshot";
      sessionId: string;
      events: TerminalEventPayload[];
    }
  | ({
      type: "terminalEvent";
    } & TerminalEventPayload);

export type MonitorSocketMessage =
  | {
      type: "monitorSummary";
      slotId: "workspace-summary";
      sessionId: string;
      generation: number;
      snapshot: MonitorSummarySnapshot;
    }
  | {
      type: "monitorSystemInfoDetail";
      slotId: "system-info-detail";
      sessionId: string;
      generation: number;
      snapshot: SystemInfoSnapshot;
    }
  | {
      type: "monitorProcessDetail";
      slotId: "process-manager-detail";
      sessionId: string;
      generation: number;
      page: ProcessDetailPage;
    };

export type SessionStatusMessage = {
  type: "sessionStatus";
  sessionId: string;
  status: "connected" | "disconnected" | "error";
  detail?: string | null;
};

type AuthMessage = {
  type: "auth";
  ok: boolean;
};

type SubscribedMessage = {
  type: "subscribed";
  slotId: string;
  sessionId: string;
  generation: number;
};

type UnsubscribedMessage = {
  type: "unsubscribed";
  slotId: string;
};

type PongMessage = {
  type: "pong";
  ts: number;
};

type ErrorMessage = {
  type: "error";
  message: string;
};

type IncomingMessage =
  | AuthMessage
  | SubscribedMessage
  | UnsubscribedMessage
  | TerminalSocketMessage
  | MonitorSocketMessage
  | SessionStatusMessage
  | PongMessage
  | ErrorMessage;

type SubscribeFrame =
  | {
      type: "subscribe";
      slotId: "active-terminal-view";
      sessionId: string;
      generation: number;
    }
  | {
      type: "subscribe";
      slotId: "workspace-summary";
      sessionId: string;
      generation: number;
      intervalMs?: number;
    }
  | {
      type: "subscribe";
      slotId: "system-info-detail";
      sessionId: string;
      generation: number;
      intervalMs?: number;
    }
  | {
      type: "subscribe";
      slotId: "process-manager-detail";
      sessionId: string;
      generation: number;
      intervalMs?: number;
      query?: string;
      sortKey?: string;
      sortDirection?: string;
      statusFilter?: string;
      page?: number;
      pageSize?: number;
      includePortsForCurrentPage?: boolean;
    };

const SLOT_ACTIVE_TERMINAL = "active-terminal-view" as const;
const SLOT_WORKSPACE_SUMMARY = "workspace-summary" as const;
const SLOT_SYSTEM_INFO_DETAIL = "system-info-detail" as const;
const SLOT_PROCESS_MANAGER_DETAIL = "process-manager-detail" as const;

function parseIncomingMessage(raw: unknown): IncomingMessage | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as IncomingMessage;
    if (!parsed || typeof parsed !== "object" || !("type" in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function emitToListeners<T>(listeners: Set<(event: T) => void>, event: T) {
  for (const listener of listeners) {
    listener(event);
  }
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
  private sessionStatusListeners = new Set<(event: SessionStatusMessage) => void>();
  private stateListeners = new Set<(state: SocketConnectionState) => void>();
  private slotSubscriptions = new Map<string, SubscribeFrame>();
  private slotGenerations = new Map<string, number>();
  private activeTerminalViewSessionId: string | null = null;
  private activeTerminalViewGeneration = 0;
  private activeTerminalViewRefCount = 0;
  private activeTerminalViewReleaseTimer: number | null = null;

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
    if (this.config) {
      return this.config;
    }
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
      case "sessionStatus":
        emitToListeners(this.sessionStatusListeners, message);
        return;
      case "pong":
      case "subscribed":
      case "unsubscribed":
      case "auth":
        return;
      case "error":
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
}

export const appWebSocketClient = new AppWebSocketClient();



