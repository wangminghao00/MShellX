"use client";

import { useCallback, useState } from "react";
import { closeRuntimeSession, reconnectRuntimeSession } from "@services/api/runtime-sessions";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";

export function useTerminal() {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const withError = useCallback(async <T,>(runner: () => Promise<T>) => {
    try {
      setError(null);
      return await runner();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      throw e;
    }
  }, []);

  const disconnect = useCallback(async (sessionId: string) => {
    ensureApiSuccess(await closeRuntimeSession(sessionId));
  }, []);

  const reconnect = useCallback(
    async (sessionId: string) => {
      setConnecting(true);
      try {
        const nextSession = await withError(() => reconnectRuntimeSession(sessionId));
        return ensureApiValue(nextSession).sessionId;
      } finally {
        setConnecting(false);
      }
    },
    [withError],
  );

  return {
    disconnect,
    reconnect,
    connecting,
    error,
  };
}


