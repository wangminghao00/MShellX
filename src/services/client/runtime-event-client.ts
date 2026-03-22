import { listen } from "@tauri-apps/api/event";
import {
  getTerminalSessionSnapshot,
  resizeTerminalSession,
  writeTerminalSession,
} from "@services/api/terminal-sessions";
import {
  TOPIC_RUNTIME_SESSION_STATUS,
  TOPIC_RUNTIME_TERMINAL_EVENT,
  type SessionStatusMessage,
  type SocketConnectionState,
  type TerminalEventPayload,
  type TerminalSocketMessage,
} from "./realtime-protocol";

export type {
  SessionStatusMessage,
  SocketConnectionState,
  TerminalEventPayload,
  TerminalSocketMessage,
} from "./realtime-protocol";

export interface RuntimeEventClient {
  getState(): SocketConnectionState;
  subscribeTerminal(listener: (event: TerminalSocketMessage) => void): () => void;
  subscribeSessionStatus(
    listener: (event: SessionStatusMessage) => void,
  ): () => void;
  subscribeState(listener: (state: SocketConnectionState) => void): () => void;
  sendTerminalWrite(sessionId: string, data: string): Promise<void>;
  sendTerminalResize(sessionId: string, rows: number, cols: number): Promise<void>;
  getTerminalSnapshot(sessionId: string): ReturnType<typeof getTerminalSessionSnapshot>;
  setTerminalSessionPaused(sessionId: string, paused: boolean): void;
  ensureConnected(): Promise<void>;
  close(): void;
}

function subscribeTauriTopic<T>(
  topic: string,
  onMessage: (payload: T) => void,
) {
  let disposed = false;
  let unlisten: (() => void) | null = null;

  void listen<T>(topic, (event) => {
    if (!disposed) {
      onMessage(event.payload);
    }
  }).then((cleanup) => {
    if (disposed) {
      cleanup();
      return;
    }
    unlisten = cleanup;
  });

  return () => {
    disposed = true;
    unlisten?.();
    unlisten = null;
  };
}

export const runtimeEventClient: RuntimeEventClient = {
  getState() {
    return "open";
  },
  subscribeState(listener) {
    listener("open");
    return () => undefined;
  },
  async sendTerminalWrite(sessionId, data) {
    if (!data) {
      return;
    }
    await writeTerminalSession(sessionId, data);
  },
  async sendTerminalResize(sessionId, rows, cols) {
    await resizeTerminalSession(sessionId, rows, cols);
  },
  getTerminalSnapshot(sessionId) {
    return getTerminalSessionSnapshot(sessionId);
  },
  subscribeTerminal(listener) {
    return subscribeTauriTopic<TerminalEventPayload>(
      TOPIC_RUNTIME_TERMINAL_EVENT,
      (payload) => {
        listener({
          type: "terminalEvent",
          ...payload,
        });
      },
    );
  },
  subscribeSessionStatus(listener) {
    return subscribeTauriTopic<SessionStatusMessage>(
      TOPIC_RUNTIME_SESSION_STATUS,
      listener,
    );
  },
  setTerminalSessionPaused() {
    return;
  },
  async ensureConnected() {
    return;
  },
  close() {
    return;
  },
};
