"use client";

import { useCallback, useMemo } from "react";
import {
  transferCancel,
  transferDownloadEntries,
  transferDownload,
  transferUploadEntries,
  transferUpload,
} from "@services/api/transfer";
import { clearFinishedRemoteTransfers } from "@services/api/remote-fs";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";
import { normalizeRemotePath } from "@utils/workspace-path";

export function useSftpTransferController(sessionId?: string) {
  const clearFinishedBySession = useSftpTransferStore(
    (state) => state.clearFinishedBySession,
  );

  const upload = useCallback(
    async (localPath: string, remotePath: string) => {
      if (!sessionId) return;
      const normalizedRemotePath = normalizeRemotePath(remotePath);
      const taskId = `upload:${sessionId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}:${normalizedRemotePath}`;
      ensureApiSuccess(
        await transferUpload(sessionId, localPath, normalizedRemotePath, taskId),
      );
    },
    [sessionId],
  );

  const download = useCallback(
    async (remotePath: string, localPath: string) => {
      if (!sessionId) return;
      const normalizedRemotePath = normalizeRemotePath(remotePath);
      const taskId = `download:${sessionId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}:${normalizedRemotePath}`;
      ensureApiSuccess(
        await transferDownload(sessionId, normalizedRemotePath, localPath, taskId),
      );
    },
    [sessionId],
  );

  const downloadEntries = useCallback(
    async (remotePaths: string[], localTargetDir: string) => {
      if (!sessionId || remotePaths.length === 0) return;
      const taskIdPrefix = `download-batch:${sessionId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      const normalizedPaths = remotePaths.map((path) => normalizeRemotePath(path));
      ensureApiSuccess(
        await transferDownloadEntries(
          sessionId,
          normalizedPaths,
          localTargetDir,
          taskIdPrefix,
        ),
      );
    },
    [sessionId],
  );

  const uploadEntries = useCallback(
    async (localPaths: string[], remoteTargetDir: string) => {
      if (!sessionId || localPaths.length === 0) return;
      ensureApiSuccess(
        await transferUploadEntries(
          sessionId,
          localPaths,
          normalizeRemotePath(remoteTargetDir),
        ),
      );
    },
    [sessionId],
  );

  const clearCompletedTransfers = useCallback(async () => {
    if (!sessionId) return;
    try {
      ensureApiSuccess(await clearFinishedRemoteTransfers(sessionId));
    } catch {
      // Preserve local cleanup when backend deletion is best effort.
    }
    clearFinishedBySession(sessionId);
  }, [clearFinishedBySession, sessionId]);

  const cancelTransfer = useCallback(
    async (id: string) => {
      if (!sessionId) return;
      ensureApiSuccess(await transferCancel(sessionId, id));
    },
    [sessionId],
  );

  return useMemo(
    () => ({
      upload,
      uploadEntries,
      download,
      downloadEntries,
      clearCompletedTransfers,
      cancelTransfer,
    }),
    [
      upload,
      uploadEntries,
      download,
      downloadEntries,
      clearCompletedTransfers,
      cancelTransfer,
    ],
  );
}
