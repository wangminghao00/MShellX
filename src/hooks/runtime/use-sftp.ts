"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useSystemTopic } from "@hooks/runtime/use-system-topic";
import { SYSTEM_TOPICS } from "@models/runtime/system-topics";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  cancelRemoteTransfer,
  createRemoteDir,
  deleteRemotePath,
  downloadRemoteEntries,
  downloadRemoteFile,
  listRemoteDir,
  renameRemotePath,
  statRemotePath,
  uploadRemoteFile,
} from "@services/api/remote-fs";
import type { SftpFileInfo, SftpTransfer } from "@models/runtime/sftp";
import { useSftpTransferStore } from "@stores/transfer/use-sftp-transfer-store";

export type { SftpFileInfo, SftpTransfer };

type ListDirOptions = {
  silent?: boolean;
};

type SftpProgressPayload = {
  taskId: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  progress: number;
  transferred: number;
  total: number;
};

function normalizeRemotePath(path: string) {
  const normalized = path.replace(/\\/g, "/").trim();
  if (!normalized) return "/";
  if (normalized === "/") return "/";
  const compact = normalized.replace(/\/+/g, "/");
  return compact.startsWith("/") ? compact : `/${compact}`;
}

function joinRemotePath(basePath: string, name: string) {
  const base = normalizeRemotePath(basePath);
  const trimmedName = name.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmedName) return base;
  return base === "/" ? `/${trimmedName}` : `${base}/${trimmedName}`;
}

export function useSFTP(sessionId?: string) {
  const [files, setFiles] = useState<SftpFileInfo[]>([]);
  const [currentPath, setCurrentPath] = useState("/");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRequestSeqRef = useRef(0);
  const loadingOwnerSeqRef = useRef<number | null>(null);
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
    () => (sessionId ? allTransfers.filter((item) => item.sessionId === sessionId) : allTransfers),
    [allTransfers, sessionId],
  );

  const createTransferId = useCallback(
    (direction: "upload" | "download", path: string) =>
      `${direction}:${sessionId ?? "unknown"}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}:${path}`,
    [sessionId],
  );

  const upsertTransfer = useCallback((task: SftpTransfer) => {
    setTransfers((prev) => [task, ...prev.filter((item) => item.id !== task.id)].slice(0, 12));
  }, [setTransfers]);

  const patchTransfer = useCallback((id: string, updater: (current: SftpTransfer) => SftpTransfer) => {
    setTransfers((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  }, [setTransfers]);

  const listDir = useCallback(
    async (path: string, options: ListDirOptions = {}) => {
      if (!sessionId) {
        setFiles([]);
        setCurrentPath("/");
        return false;
      }

      const nextPath = normalizeRemotePath(path);
      const requestSeq = ++listRequestSeqRef.current;
      const shouldToggleLoading = !options.silent;
      if (shouldToggleLoading) {
        loadingOwnerSeqRef.current = requestSeq;
        setLoading(true);
      } else if (loadingOwnerSeqRef.current !== null) {
        loadingOwnerSeqRef.current = requestSeq;
      }
      if (!options.silent) {
        setError(null);
      }
      try {
        const result = ensureApiValue(await listRemoteDir(sessionId, nextPath));
        if (requestSeq !== listRequestSeqRef.current) {
          return false;
        }
        setFiles(result);
        setCurrentPath(nextPath);
        return true;
      } catch (err) {
        if (requestSeq !== listRequestSeqRef.current) {
          return false;
        }
        const message = err instanceof Error ? err.message : String(err);
        if (!options.silent) {
          setError(message);
          toast.error(message);
        }
        return false;
      } finally {
        if (loadingOwnerSeqRef.current === requestSeq) {
          loadingOwnerSeqRef.current = null;
          setLoading(false);
        }
      }
    },
    [sessionId],
  );

  const refresh = useCallback(async () => {
    await listDir(currentPath);
  }, [currentPath, listDir]);

  const createDir = useCallback(
    async (nameOrPath: string) => {
      if (!sessionId) return;
      const path = nameOrPath.startsWith("/") ? normalizeRemotePath(nameOrPath) : joinRemotePath(currentPath, nameOrPath);
      ensureApiSuccess(await createRemoteDir(sessionId, path));
      await listDir(currentPath);
    },
    [currentPath, listDir, sessionId],
  );

  const deleteFile = useCallback(
    async (path: string, isDir: boolean) => {
      if (!sessionId) return;
      ensureApiSuccess(await deleteRemotePath(sessionId, normalizeRemotePath(path), isDir));
      await listDir(currentPath);
    },
    [currentPath, listDir, sessionId],
  );

  const rename = useCallback(
    async (oldPath: string, newNameOrPath: string) => {
      if (!sessionId) return;
      const newPath = newNameOrPath.startsWith("/")
        ? normalizeRemotePath(newNameOrPath)
        : joinRemotePath(currentPath, newNameOrPath);
      ensureApiSuccess(await renameRemotePath(sessionId, normalizeRemotePath(oldPath), newPath));
      await listDir(currentPath);
    },
    [currentPath, listDir, sessionId],
  );

  const stat = useCallback(
    async (path: string) => {
      if (!sessionId) return null;
      return ensureApiValue(await statRemotePath(sessionId, normalizeRemotePath(path)));
    },
    [sessionId],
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
        await listDir(currentPath);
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
    [createTransferId, currentPath, listDir, patchTransfer, sessionId, upsertTransfer],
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
      ensureApiSuccess(await downloadRemoteEntries(sessionId, remotePaths, localTargetDir, prefix));
    },
    [sessionId],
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
      return [transfer, ...prev.filter((item) => item.id !== id)].slice(0, 12);
    });
  }, [latestSftpEvent, sessionId, setTransfers]);

  const retryTransfer = useCallback(
    async (transfer: SftpTransfer) => {
      if (transfer.direction === "upload") {
        if (!transfer.localPath) {
          throw new Error("Missing local upload path");
        }
        await upload(transfer.localPath, transfer.remotePath);
        return;
      }

      if (!transfer.localPath) {
        throw new Error("Missing local download path");
      }
      await download(transfer.remotePath, transfer.localPath);
    },
    [download, upload],
  );

  const clearCompletedTransfers = useCallback(() => {
    setTransfers((prev) => prev.filter((item) => item.status === "running"));
  }, [setTransfers]);

  const dismissTransfer = useCallback((id: string) => {
    setTransfers((prev) => prev.filter((item) => item.id !== id));
  }, [setTransfers]);

  const cancelTransfer = useCallback(
    async (id: string) => {
      if (!sessionId) return;
      await cancelRemoteTransfer(sessionId, id);
      patchTransfer(id, (current) => ({
        ...current,
        status: "canceled",
        error: null,
        finishedAt: Date.now(),
      }));
    },
    [patchTransfer, sessionId],
  );

  useEffect(() => {
    if (!sessionId) {
      listRequestSeqRef.current += 1;
      loadingOwnerSeqRef.current = null;
      setFiles([]);
      setCurrentPath("/");
      setLoading(false);
      setError(null);
      return;
    }
    void listDir("/");
  }, [listDir, sessionId]);

  return useMemo(
    () => ({
      files,
      currentPath,
      loading,
      error,
      transfers,
      listDir,
      refresh,
      createDir,
      deleteFile,
      rename,
      stat,
      upload,
      download,
      downloadEntries,
      retryTransfer,
      clearCompletedTransfers,
      cancelTransfer,
      dismissTransfer,
    }),
    [
      files,
      currentPath,
      loading,
      error,
      transfers,
      listDir,
      refresh,
      createDir,
      deleteFile,
      rename,
      stat,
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

export { joinRemotePath, normalizeRemotePath };



