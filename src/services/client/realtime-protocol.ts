import type {
  MonitorSummarySnapshot,
  ProcessDetailPage,
  SystemInfoSnapshot,
} from "@services/api/monitoring";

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

export const TOPIC_RUNTIME_SESSION_STATUS = "runtime-session-status" as const;
export const TOPIC_RUNTIME_TERMINAL_EVENT = "runtime-terminal-event" as const;
