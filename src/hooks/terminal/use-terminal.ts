"use client";

import { useCallback, useState } from "react";
import {
  closeWorkspaceSession,
  reopenWorkspaceTerminal,
  type WorkspaceSessionDescriptor,
} from "@services/api/workspace-sessions";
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

  const closeWorkspace = useCallback(async (workspaceSessionId: string) => {
    ensureApiSuccess(
      await closeWorkspaceSession(workspaceSessionId, "all"),
    );
  }, []);

  const disconnectTerminal = useCallback(async (workspaceSessionId: string) => {
    ensureApiSuccess(
      await closeWorkspaceSession(workspaceSessionId, "terminal"),
    );
  }, []);

  const reconnect = useCallback(
    async (workspaceSessionId: string) => {
      setConnecting(true);
      try {
        const nextSession = await withError(() =>
          reopenWorkspaceTerminal(workspaceSessionId),
        );
        return ensureApiValue(nextSession) as WorkspaceSessionDescriptor;
      } finally {
        setConnecting(false);
      }
    },
    [withError],
  );

  return {
    closeWorkspace,
    disconnectTerminal,
    reconnect,
    connecting,
    error,
  };
}


