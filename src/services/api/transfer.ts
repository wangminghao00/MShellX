import { tauriInvoke } from "@services/client/tauri-client";

export type TransferTaskSnapshot = {
  taskId: string;
  sessionId: string;
  direction: "upload" | "download";
  path: string;
  status: "running" | "completed" | "failed" | "canceled";
  progress: number;
  transferred: number;
  total: number;
  error: string;
  createdAt: number;
  updatedAt: number;
};

export function transferUpload(
  transferSessionId: string,
  localPath: string,
  remotePath: string,
  taskId?: string,
) {
  return tauriInvoke("transfer_upload", {
    transferSessionId,
    localPath,
    remotePath,
    taskId,
  });
}

export function transferDownload(
  transferSessionId: string,
  remotePath: string,
  localPath: string,
  taskId?: string,
) {
  return tauriInvoke("transfer_download", {
    transferSessionId,
    remotePath,
    localPath,
    taskId,
  });
}

export function transferUploadEntries(
  transferSessionId: string,
  localPaths: string[],
  remoteTargetDir: string,
) {
  return tauriInvoke("transfer_upload_entries", {
    transferSessionId,
    localPaths,
    remoteTargetDir,
  });
}

export function transferDownloadEntries(
  transferSessionId: string,
  remotePaths: string[],
  localTargetDir: string,
  taskIdPrefix?: string,
) {
  return tauriInvoke("transfer_download_entries", {
    transferSessionId,
    remotePaths,
    localTargetDir,
    taskIdPrefix,
  });
}

export function transferCancel(transferSessionId: string, taskId: string) {
  return tauriInvoke<boolean>("transfer_cancel", {
    transferSessionId,
    taskId,
  });
}

export function transferList(transferSessionId: string) {
  return tauriInvoke<TransferTaskSnapshot[]>("transfer_list", {
    transferSessionId,
  });
}
