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
  type TerminalEventPayload,
  type TerminalSocketMessage,
} from "./realtime-protocol";

export type {
  SessionStatusMessage,
  TerminalEventPayload,
  TerminalSocketMessage,
} from "./realtime-protocol";

export interface RuntimeEventClient {
  subscribeTerminal(listener: (event: TerminalSocketMessage) => void): () => void;
  subscribeSessionStatus(
    listener: (event: SessionStatusMessage) => void,
  ): () => void;
  sendTerminalWrite(sessionId: string, data: string): Promise<void>;
  sendTerminalResize(sessionId: string, rows: number, cols: number): Promise<void>;
  getTerminalSnapshot(sessionId: string): ReturnType<typeof getTerminalSessionSnapshot>;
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
};
