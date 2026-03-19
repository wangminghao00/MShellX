"use client";

import { useCallback } from "react";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";

export function useWorkspaceTransferRecord(sessionId?: string) {
  const setTransferStore = useSftpTransferStore((state) => state.setTransfers);

  return useCallback(
    (args: {
      direction: "upload" | "download";
      path: string;
      status: "running" | "completed" | "failed";
      total: number;
      transferred: number;
      error?: string | null;
      localPath?: string;
    }) => {
      if (!sessionId) return;
      const id = `editor:${args.direction}:${args.path}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      setTransferStore((prev) => [
        {
          id,
          sessionId,
          direction: args.direction,
          path: args.path,
          localPath: args.localPath,
          remotePath: args.path,
          progress: args.total > 0 ? Math.round((args.transferred / args.total) * 100) : 100,
          transferred: args.transferred,
          total: args.total,
          status: args.status,
          error: args.error ?? null,
          startedAt: Date.now(),
          finishedAt: Date.now(),
        },
        ...prev,
      ].slice(0, 20));
    },
    [sessionId, setTransferStore],
  );
}
