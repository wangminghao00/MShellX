"use client";

import { useCallback, useMemo } from "react";
import { useSftpDirectoryBrowser } from "@hooks/runtime/use-sftp-directory-browser";
import { useSftpTransferController } from "@hooks/runtime/use-sftp-transfer-controller";
import type { SftpFileInfo, SftpTransfer } from "@models/runtime/sftp";

export type { SftpFileInfo, SftpTransfer };

export function useSFTP(sessionId?: string) {
  const {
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
  } = useSftpDirectoryBrowser(sessionId);
  const {
    transfers,
    upload,
    download,
    downloadEntries,
    retryTransfer,
    clearCompletedTransfers,
    cancelTransfer,
    dismissTransfer,
  } = useSftpTransferController(sessionId);

  const uploadAndRefresh = useCallback(
    async (localPath: string, remotePath: string) => {
      await upload(localPath, remotePath);
      await listDir(currentPath);
    },
    [currentPath, listDir, upload],
  );

  return useMemo(
    () => ({
      browser: {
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
      },
      transfer: {
        transfers,
        upload: uploadAndRefresh,
        download,
        downloadEntries,
        retryTransfer,
        clearCompletedTransfers,
        cancelTransfer,
        dismissTransfer,
      },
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
      uploadAndRefresh,
      download,
      downloadEntries,
      retryTransfer,
      clearCompletedTransfers,
      cancelTransfer,
      dismissTransfer,
    ],
  );
}



