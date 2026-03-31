import { tauriInvoke } from "@services/client/tauri-client";
import type { RemoteFileInfo, RemoteTextFile } from "@models/runtime/remote-fs";

export type RemoteTransferStatus = "pending" | "running" | "completed" | "failed" | "canceled";

export type RemoteTransferTaskStatus = {
  taskId: string;
  status: RemoteTransferStatus;
};

export function listRemoteDir(sessionId: string, path: string) {
  return tauriInvoke<RemoteFileInfo[]>("remote_fs_list_dir", { sessionId, path });
}

export function statRemotePath(sessionId: string, path: string) {
  return tauriInvoke<RemoteFileInfo>("remote_fs_stat", { sessionId, path });
}

export function createRemoteDir(sessionId: string, path: string) {
  return tauriInvoke("remote_fs_create_dir", { sessionId, path });
}

export function createRemoteFile(sessionId: string, path: string) {
  return tauriInvoke("remote_fs_create_file", { sessionId, path });
}

export function deleteRemotePath(sessionId: string, path: string, isDir: boolean) {
  return tauriInvoke("remote_fs_delete", { sessionId, path, isDir });
}

export function renameRemotePath(sessionId: string, oldPath: string, newPath: string) {
  return tauriInvoke("remote_fs_rename", { sessionId, oldPath, newPath });
}

export function readRemoteFile(sessionId: string, path: string) {
  return tauriInvoke<RemoteTextFile>("remote_fs_read_file", { sessionId, path });
}

export function writeRemoteFile(sessionId: string, path: string, content: string) {
  return tauriInvoke("remote_fs_write_file", { sessionId, path, content });
}

export function uploadRemoteFile(
  sessionId: string,
  localPath: string,
  remotePath: string,
  taskId?: string,
) {
  return tauriInvoke("remote_fs_upload", { sessionId, localPath, remotePath, taskId });
}

export function uploadRemoteEntries(
  sessionId: string,
  localPaths: string[],
  remoteTargetDir: string,
) {
  return tauriInvoke("remote_fs_upload_entries", {
    sessionId,
    localPaths,
    remoteTargetDir,
  });
}

export function downloadRemoteFile(
  sessionId: string,
  remotePath: string,
  localPath: string,
  taskId?: string,
) {
  return tauriInvoke("remote_fs_download", { sessionId, remotePath, localPath, taskId });
}

export function downloadRemoteEntries(
  sessionId: string,
  remotePaths: string[],
  localTargetDir: string,
  taskIdPrefix?: string,
) {
  return tauriInvoke("remote_fs_download_entries", {
    sessionId,
    remotePaths,
    localTargetDir,
    taskIdPrefix,
  });
}

export function cancelRemoteTransfer(sessionId: string, taskId: string) {
  return tauriInvoke<boolean>("remote_fs_cancel_transfer", { sessionId, taskId });
}

export function listRemoteTransferTasks(sessionId: string) {
  return tauriInvoke<RemoteTransferTaskStatus[]>("remote_fs_list_transfer_tasks", { sessionId });
}

export function clearFinishedRemoteTransfers(sessionId: string) {
  return tauriInvoke<number>("remote_fs_clear_finished_transfers", { sessionId });
}

