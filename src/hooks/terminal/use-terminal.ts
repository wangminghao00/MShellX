"use client";

import { useCallback, useState } from "react";
import {
  closeWorkspaceSession,
  reopenWorkspaceTerminal,
  type WorkspaceSessionDescriptor,
} from "@services/api/workspace-sessions";
import {
  ensureApiSuccess,
  ensureApiValue,
  isApiSuccess,
} from "@services/client/tauri-client";

type ApiError = Error & { code?: number };

function createApiError(code: number, message: string) {
  const error: ApiError = new Error(message || `API error ${code}`);
  error.code = code;
  return error;
}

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
    async (workspaceSessionId: string, passwordOverride?: string | null) => {
      setConnecting(true);
      try {
        const nextSession = await withError(async () => {
          const response = await reopenWorkspaceTerminal(
            workspaceSessionId,
            passwordOverride,
          );
          if (!isApiSuccess(response)) {
            throw createApiError(response.code, response.msg);
          }
          return response;
        });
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


