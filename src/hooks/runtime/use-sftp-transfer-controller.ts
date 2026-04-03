"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useI18n } from "@hooks/app/use-i18n";
import { useSystemTopic } from "@hooks/runtime/use-system-topic";
import { SYSTEM_TOPICS } from "@models/runtime/system-topics";
import type { SftpTransfer } from "@models/runtime/sftp";
import {
  cancelRemoteTransfer,
  clearFinishedRemoteTransfers,
  downloadRemoteEntries,
  downloadRemoteFile,
  uploadRemoteFile,
} from "@services/api/remote-fs";
import { ensureApiSuccess } from "@services/client/tauri-client";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";
import { normalizeRemotePath } from "@utils/workspace-path";

type SftpProgressPayload = {
  taskId: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  progress: number;
  transferred: number;
  total: number;
};

type TransferUpdater = (current: SftpTransfer) => SftpTransfer;

export function useSftpTransferController(sessionId?: string) {
  const { t } = useI18n();
  const allTransfers = useSftpTransferStore((state) => state.transfers);
  const setTransfers = useSftpTransferStore((state) => state.setTransfers);
  const { latest: latestSftpEvent } = useSystemTopic<SftpProgressPayload>(
    SYSTEM_TOPICS.sftp,
    {
      enabled: Boolean(sessionId),
      getMessageKey: (payload) =>
        `${payload.taskId}:${payload.progress}:${payload.transferred}`,
    },
  );

  const transfers = useMemo(
    () => (sessionId ? allTransfers.filter((item) => item.sessionId === sessionId) : []),
    [allTransfers, sessionId],
  );

  const createTransferId = useCallback(
    (direction: "upload" | "download", path: string) =>
      `${direction}:${sessionId ?? "unknown"}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}:${path}`,
    [sessionId],
  );

  const upsertTransfer = useCallback(
    (task: SftpTransfer) => {
      setTransfers((prev) => [task, ...prev.filter((item) => item.id !== task.id)].slice(0, 20));
    },
    [setTransfers],
  );

  const patchTransfer = useCallback(
    (id: string, updater: TransferUpdater) => {
      setTransfers((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
    },
    [setTransfers],
  );

  const upload = useCallback(
    async (localPath: string, remotePath: string) => {
      if (!sessionId) return;
      const normalizedRemotePath = normalizeRemotePath(remotePath);
      const id = createTransferId("upload", normalizedRemotePath);
      upsertTransfer({
        id,
        sessionId,
        direction: "upload",
        path: normalizedRemotePath,
        localPath,
        remotePath: normalizedRemotePath,
        progress: 0,
        transferred: 0,
        total: 0,
        status: "running",
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      });

      try {
        ensureApiSuccess(await uploadRemoteFile(sessionId, localPath, normalizedRemotePath, id));
        patchTransfer(id, (current) => ({
          ...current,
          status: "completed",
          progress: 100,
          finishedAt: Date.now(),
          error: null,
        }));
      } catch (uploadError) {
        const message = uploadError instanceof Error ? uploadError.message : String(uploadError);
        patchTransfer(id, (current) => ({
          ...current,
          status: message.toLowerCase().includes("cancel") ? "canceled" : "failed",
          error: message,
          finishedAt: Date.now(),
        }));
        throw uploadError;
      }
    },
    [createTransferId, patchTransfer, sessionId, upsertTransfer],
  );

  const download = useCallback(
    async (remotePath: string, localPath: string) => {
      if (!sessionId) return;
      const normalizedRemotePath = normalizeRemotePath(remotePath);
      const id = createTransferId("download", normalizedRemotePath);
      upsertTransfer({
        id,
        sessionId,
        direction: "download",
        path: normalizedRemotePath,
        localPath,
        remotePath: normalizedRemotePath,
        progress: 0,
        transferred: 0,
        total: 0,
        status: "running",
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      });

      try {
        ensureApiSuccess(await downloadRemoteFile(sessionId, normalizedRemotePath, localPath, id));
        patchTransfer(id, (current) => ({
          ...current,
          status: "completed",
          progress: 100,
          finishedAt: Date.now(),
          error: null,
        }));
      } catch (downloadError) {
        const message = downloadError instanceof Error ? downloadError.message : String(downloadError);
        patchTransfer(id, (current) => ({
          ...current,
          status: message.toLowerCase().includes("cancel") ? "canceled" : "failed",
          error: message,
          finishedAt: Date.now(),
        }));
        throw downloadError;
      }
    },
    [createTransferId, patchTransfer, sessionId, upsertTransfer],
  );

  const downloadEntries = useCallback(
    async (remotePaths: string[], localTargetDir: string) => {
      if (!sessionId || remotePaths.length === 0) return;
      const prefix = `download-batch:${sessionId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      const normalizedPaths = remotePaths.map((path) => normalizeRemotePath(path));
      const pathLabel =
        normalizedPaths.length === 1
          ? normalizedPaths[0]
          : `${normalizedPaths[0]} +${normalizedPaths.length - 1}`;

      upsertTransfer({
        id: prefix,
        sessionId,
        direction: "download",
        path: pathLabel,
        localPath: localTargetDir,
        remotePath: pathLabel,
        progress: 0,
        transferred: 0,
        total: 0,
        status: "running",
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      });

      try {
        ensureApiSuccess(
          await downloadRemoteEntries(sessionId, normalizedPaths, localTargetDir, prefix),
        );
        patchTransfer(prefix, (current) => ({
          ...current,
          status: "completed",
          progress: 100,
          finishedAt: Date.now(),
          error: null,
        }));
      } catch (downloadError) {
        const message =
          downloadError instanceof Error ? downloadError.message : String(downloadError);
        patchTransfer(prefix, (current) => ({
          ...current,
          status: message.toLowerCase().includes("cancel") ? "canceled" : "failed",
          error: message,
          finishedAt: Date.now(),
        }));
        throw downloadError;
      }
    },
    [patchTransfer, sessionId, upsertTransfer],
  );

  useEffect(() => {
    if (!latestSftpEvent || latestSftpEvent.sessionId !== sessionId) return;
    const id = latestSftpEvent.taskId;
    setTransfers((prev) => {
      const existing = prev.find((item) => item.id === id);
      const transfer: SftpTransfer = {
        id,
        sessionId,
        direction: latestSftpEvent.direction,
        path: latestSftpEvent.path,
        localPath: existing?.localPath,
        remotePath: existing?.remotePath ?? latestSftpEvent.path,
        progress: latestSftpEvent.progress,
        transferred: latestSftpEvent.transferred,
        total: latestSftpEvent.total,
        status: latestSftpEvent.progress >= 100 ? "completed" : "running",
        error: null,
        startedAt: existing?.startedAt ?? Date.now(),
        finishedAt: latestSftpEvent.progress >= 100 ? Date.now() : null,
      };
      return [transfer, ...prev.filter((item) => item.id !== id)].slice(0, 20);
    });
  }, [latestSftpEvent, sessionId, setTransfers]);

  const retryTransfer = useCallback(
    async (transfer: SftpTransfer) => {
      if (transfer.direction === "upload") {
        if (!transfer.localPath) {
          throw new Error(t("workspace.missingLocalPath"));
        }
        await upload(transfer.localPath, transfer.remotePath);
        return;
      }

      if (!transfer.localPath) {
        throw new Error(t("workspace.missingLocalPath"));
      }
      await download(transfer.remotePath, transfer.localPath);
    },
    [download, t, upload],
  );

  const clearCompletedTransfers = useCallback(async () => {
    if (sessionId) {
      try {
        ensureApiSuccess(await clearFinishedRemoteTransfers(sessionId));
      } catch {
        // Keep local cleanup as source of truth for UI even when backend cleanup is best effort.
      }
    }
    setTransfers((prev) =>
      prev.filter((item) => item.sessionId !== sessionId || item.status === "running"),
    );
  }, [sessionId, setTransfers]);

  const dismissTransfer = useCallback(
    (id: string) => {
      setTransfers((prev) => prev.filter((item) => item.id !== id));
    },
    [setTransfers],
  );

  const cancelTransfer = useCallback(
    async (id: string) => {
      if (!sessionId) return;
      ensureApiSuccess(await cancelRemoteTransfer(sessionId, id));
      patchTransfer(id, (current) => ({
        ...current,
        status: "canceled",
        error: null,
        finishedAt: Date.now(),
      }));
    },
    [patchTransfer, sessionId],
  );

  return useMemo(
    () => ({
      transfers,
      upload,
      download,
      downloadEntries,
      retryTransfer,
      clearCompletedTransfers,
      cancelTransfer,
      dismissTransfer,
    }),
    [
      transfers,
      upload,
      download,
      downloadEntries,
      retryTransfer,
      clearCompletedTransfers,
      cancelTransfer,
      dismissTransfer,
    ],
  );
}
