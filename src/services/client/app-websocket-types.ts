import type { AiRunEvent, AiRunSnapshot } from "@services/api/ai";
import type {
  MonitorSummarySnapshot,
  ProcessDetailPage,
  SystemInfoSnapshot,
} from "@services/api/monitoring";
import type { RealtimeConfig } from "@services/api/realtime";

export type WebSocketConfig = RealtimeConfig;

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

export type SchedulerSocketMessage = {
  type: "schedulerEvent";
  slotId: "scheduler-events";
  sessionId: string;
  generation: number;
  event: {
    taskId: string;
    taskName: string;
    status: string;
    message: string;
    createdAt: number;
  };
};

export type AIRunStreamSocketMessage =
  | {
      type: "aiRunSnapshot";
      slotId: "ai-run-stream";
      sessionId: string;
      generation: number;
      snapshot: AiRunSnapshot;
    }
  | {
      type: "aiRunEvent";
      slotId: "ai-run-stream";
      sessionId: string;
      generation: number;
      event: AiRunEvent;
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

export type IncomingMessage =
  | AuthMessage
  | SubscribedMessage
  | UnsubscribedMessage
  | TerminalSocketMessage
  | MonitorSocketMessage
  | SessionStatusMessage
  | SchedulerSocketMessage
  | AIRunStreamSocketMessage
  | PongMessage
  | ErrorMessage;

export type SubscribeFrame =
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
    }
  | {
      type: "subscribe";
      slotId: "scheduler-events";
      sessionId: string;
      generation: number;
    }
  | {
      type: "subscribe";
      slotId: "ai-run-stream";
      sessionId: string;
      generation: number;
    };

export const SLOT_ACTIVE_TERMINAL = "active-terminal-view" as const;
export const SLOT_WORKSPACE_SUMMARY = "workspace-summary" as const;
export const SLOT_SYSTEM_INFO_DETAIL = "system-info-detail" as const;
export const SLOT_PROCESS_MANAGER_DETAIL = "process-manager-detail" as const;
export const SLOT_SCHEDULER_EVENTS = "scheduler-events" as const;
export const SLOT_AI_RUN_STREAM = "ai-run-stream" as const;

export function parseIncomingMessage(raw: unknown): IncomingMessage | null {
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

export function emitToListeners<T>(listeners: Set<(event: T) => void>, event: T) {
  for (const listener of listeners) {
    listener(event);
  }
}
