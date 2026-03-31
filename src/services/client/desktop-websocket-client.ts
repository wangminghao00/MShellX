"use client";

import {
  parseDesktopSocketMessage,
  type DesktopSocketClientMessage,
  type DesktopSocketConnectionState,
  type DesktopSocketServerMessage,
  type DesktopWebSocketConfig,
} from "@services/api/desktop-realtime";

type DesktopWebSocketClientOptions = {
  onStateChange?: (state: DesktopSocketConnectionState) => void;
  onSnapshot?: (message: Extract<DesktopSocketServerMessage, { type: "snapshot" }>) => void;
  onDelta?: (message: Extract<DesktopSocketServerMessage, { type: "delta" }>) => void;
  onBinaryFrame?: (payload: ArrayBuffer) => void;
  onError?: (message: string) => void;
};

export class DesktopWebSocketClient {
  private socket: WebSocket | null = null;
  private state: DesktopSocketConnectionState = "closed";

  constructor(private readonly options: DesktopWebSocketClientOptions = {}) {}

  getState() {
    return this.state;
  }

  async connect(config: DesktopWebSocketConfig) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      return;
    }

    this.setState("connecting");

    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(config.url);
      socket.binaryType = "arraybuffer";
      let settled = false;
      const authTimer = window.setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        socket.close();
        reject(new Error("Desktop websocket auth timed out"));
      }, 5000);

      const finish = (error?: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(authTimer);
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };

      socket.onopen = () => {
        this.socket = socket;
        socket.send(
          JSON.stringify({
            type: "auth",
            token: config.token,
            windowId: config.windowId,
            sessionId: config.sessionId,
          } satisfies DesktopSocketClientMessage),
        );
      };

      socket.onmessage = (event) => {
        if (typeof event.data === "string") {
          const message = parseDesktopSocketMessage(event.data);
          if (!message) {
            return;
          }
          if (!settled) {
            if (message.type !== "auth-ok") {
              return;
            }
            this.bindSocket(socket);
            finish();
            return;
          }
          this.handleMessage(message);
          return;
        }

        if (event.data instanceof ArrayBuffer) {
          this.options.onBinaryFrame?.(event.data);
        }
      };

      socket.onerror = () => {
        finish(new Error("Desktop websocket connect failed"));
      };

      socket.onclose = () => {
        if (!settled) {
          finish(new Error("Desktop websocket closed before auth"));
          return;
        }
        this.handleClose();
      };
    });
  }

  async send(frame: DesktopSocketClientMessage) {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Desktop websocket is not connected");
    }
    socket.send(JSON.stringify(frame));
  }

  close() {
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.close();
    }
    this.setState("closed");
  }

  private bindSocket(socket: WebSocket) {
    this.socket = socket;
    this.setState("open");
    socket.onclose = () => {
      this.handleClose();
    };
  }

  private handleMessage(message: DesktopSocketServerMessage) {
    switch (message.type) {
      case "snapshot":
        this.options.onSnapshot?.(message);
        return;
      case "delta":
        this.options.onDelta?.(message);
        return;
      case "error":
        this.options.onError?.(message.message);
        return;
      case "auth-ok":
      case "pong":
        return;
    }
  }

  private handleClose() {
    this.socket = null;
    this.setState("closed");
  }

  private setState(next: DesktopSocketConnectionState) {
    if (this.state === next) {
      return;
    }
    this.state = next;
    this.options.onStateChange?.(next);
  }
}
