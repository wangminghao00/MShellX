"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@components/ui/notify";
import { ensureApiSuccess, ensureApiValue } from "@services/client/tauri-client";
import {
  createRemoteDir,
  deleteRemotePath,
  listRemoteDir,
  renameRemotePath,
  statRemotePath,
} from "@services/api/remote-fs";
import type { SftpFileInfo } from "@models/runtime/sftp";
import { joinRemotePath, normalizeRemotePath } from "@utils/workspace-path";

export type ListDirOptions = {
  silent?: boolean;
};

export function useSftpDirectoryBrowser(sessionId?: string) {
  const [files, setFiles] = useState<SftpFileInfo[]>([]);
  const [currentPath, setCurrentPath] = useState("/");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRequestSeqRef = useRef(0);
  const loadingOwnerSeqRef = useRef<number | null>(null);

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
      const path = nameOrPath.startsWith("/")
        ? normalizeRemotePath(nameOrPath)
        : joinRemotePath(currentPath, nameOrPath);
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
      ensureApiSuccess(
        await renameRemotePath(sessionId, normalizeRemotePath(oldPath), newPath),
      );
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
      listDir,
      refresh,
      createDir,
      deleteFile,
      rename,
      stat,
    }),
    [
      files,
      currentPath,
      loading,
      error,
      listDir,
      refresh,
      createDir,
      deleteFile,
      rename,
      stat,
    ],
  );
}
